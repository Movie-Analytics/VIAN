import { parse, stringify } from 'subtitle'
const { dialog } = require('electron')
import { app, shell } from 'electron'
import fs from 'fs'
import path from 'path'

import cleanUpWorker from './workers/cleanup_worker?nodeWorker'
import exportAnnotationsWorker from './workers/export_annotations_worker?nodeWorker'
import exportMediaPkgWorker from './workers/export_mediapkg_worker?nodeWorker'
import exportProjectWorker from './workers/export_project_worker?nodeWorker'
import exportScreenshotWorker from './workers/export_screenshot_worker?nodeWorker'
import exportScreenshotsWorker from './workers/export_screenshots_worker?nodeWorker'
import importMediaPkgTracksWorker from './workers/import_mediapkg_tracks_worker?nodeWorker'
import importMediaPkgWorker from './workers/import_mediapkg_worker?nodeWorker'
import importProjectWorker from './workers/import_project_worker?nodeWorker'
import listMediaPkgTracksWorker from './workers/list_mediapkg_tracks_worker?nodeWorker'
import screenshotGenerationWorker from './workers/screenshot_generation_worker?nodeWorker'
import screenshotsGenerationWorker from './workers/screenshots_generation_worker?nodeWorker'
import shotBoundaryWorker from './workers/shotboundary_worker?nodeWorker'
import videoInfoWorker from './workers/videoinfo_worker?nodeWorker'

const BUG_REPORT_MAX_ERROR_LENGTH = 3000
const BUG_REPORT_URL = 'https://github.com/Movie-Analytics/VIAN/issues/new'
const CANCEL_TIMEOUT_MS = 10000
const COOPERATIVE_JOB_TYPES = ['shotboundary-detection', 'screenshots-generation']
const DATA_DIR = 'vian'
// Re-encodes of the same video can differ slightly in length, so allow some slack
const FPS_TOLERANCE = 0.01
const FRAME_COUNT_TOLERANCE = 0.01

const UNSUPPORTED_CODECS = ['av1']

const getDataPath = (projectId = '') => path.join(app.getPath('userData'), DATA_DIR, projectId)

const getStorePath = (projectId, name) => path.join(getDataPath(projectId), `${name}.json`)

export const logError = (msg) => {
  const logPath = getDataPath('error.log')
  const logMessage = `[${new Date().toISOString()}]: ${msg}\n`
  fs.appendFileSync(logPath, logMessage, 'utf8')
}

class JobManager {
  constructor() {
    this.jobs = new Map()
  }

  createJob(type, worker, projectId) {
    const job = {
      creation: Date.now(),
      id: this.jobs.size,
      projectId,
      status: 'RUNNING',
      type,
      worker
    }
    this.jobs.set(job.id, job)
    return job
  }

  updateJobStatus(channel, jobId, status) {
    const job = this.jobs.get(jobId)
    if (job) {
      job.status = status
      this.sendJobsUpdate(channel)
    } else {
      console.warn('Job not found. Status cannot be updated')
    }
  }

  terminateJob(jobId) {
    const job = this.jobs.get(jobId)
    if (!job) return false

    if (COOPERATIVE_JOB_TYPES.includes(job.type)) {
      job.worker.postMessage({ type: 'TERMINATE' })
    } else {
      job.worker.terminate()
      job.status = 'CANCELED'
    }
    return true
  }

  // Cancellation of native ffmpeg/ONNX work is cooperative: TERMINATE only
  // flips a flag the decode loop polls between frames, and the worker
  // reports back with a final status message once it has actually unwound.
  // Waiting for that message (instead of a fixed delay) avoids force-exiting
  // the app while that native thread is still running.
  waitForJobToFinish(job) {
    if (!COOPERATIVE_JOB_TYPES.includes(job.type)) return Promise.resolve()

    return new Promise((resolve) => {
      const timer = setTimeout(resolve, CANCEL_TIMEOUT_MS)
      job.worker.once('message', () => {
        clearTimeout(timer)
        job.worker.terminate().catch((error) => console.error('Failed to terminate worker:', error))
        resolve()
      })
    })
  }

  sendJobsUpdate(channel) {
    channel.sender.send('jobs-update', JSON.parse(JSON.stringify(Array.from(this.jobs.values()))))
  }

  createWorkerJob(channel, type, worker, projectId) {
    const job = this.createJob(type, worker, projectId)

    worker.on('error', (error) => {
      console.error(`Worker error in ${type}:`, error)
      logError(`Error in worker: ${error.stack || error.message}`)
      job.error = error.stack || error.message
      this.updateJobStatus(channel, job.id, 'ERROR')
    })

    this.sendJobsUpdate(channel)
    return job
  }

  async cancelAllOperations() {
    const jobs = Array.from(this.jobs.values())
    const runningJobs = jobs.filter((job) => job.status === 'RUNNING')

    await Promise.all(
      runningJobs.map((job) => {
        const finished = this.waitForJobToFinish(job)
        this.terminateJob(job.id)
        return finished
      })
    )
    return true
  }
}

// exported functions ↓
export const jobManager = new JobManager()

// Opens a prefilled GitHub issue; the user reviews it before submitting
const openBugReport = (jobType, videoInfo, error) => {
  const body = [
    'Thanks for reporting this. If you can, tell us what you were doing when it happened:',
    '',
    '',
    `Version: ${app.getVersion()}`,
    `System: ${process.platform} ${process.getSystemVersion()} (${process.arch})`,
    `Job: ${jobType}`,
    ...(videoInfo.length ? ['', 'Video:', ...videoInfo] : []),
    '',
    'Error:',
    '```',
    error.slice(0, BUG_REPORT_MAX_ERROR_LENGTH),
    '```'
  ].join('\n')
  shell.openExternal(`${BUG_REPORT_URL}?body=${encodeURIComponent(body)}`)
}

const describeVideo = (entries) =>
  entries.filter(([, value]) => value).map(([name, value]) => `${name}: ${value}`)

export const reportBug = (jobId) => {
  const job = jobManager.jobs.get(jobId)
  if (!job) return

  const mainStorePath = getStorePath(job.projectId, 'main')
  const mainStore = fs.existsSync(mainStorePath)
    ? JSON.parse(fs.readFileSync(mainStorePath, 'utf8'))
    : {}
  const videoInfo = describeVideo([
    ['container', mainStore.formatName],
    ['extension', mainStore.video && path.extname(mainStore.video)],
    ['codec', mainStore.codecName],
    ['pixel format', mainStore.pixelFormat],
    ['size', mainStore.width && `${mainStore.width}x${mainStore.height}`],
    ['fps', mainStore.fps],
    ['frames', mainStore.numFrames],
    ['bit rate', mainStore.bitRate]
  ])
  openBugReport(job.type, videoInfo, job.error || '')
}

export const selectFile = (filters) => {
  const result = dialog.showOpenDialogSync({
    filters,
    properties: ['openFile']
  })
  return result?.[0] || null
}

export const openVideoDialog = () => {
  const video = selectFile([{ extensions: ['mp4', 'mov'], name: 'Videos' }])
  if (!video) return null
  return {
    location: `app://${video}`,
    name: path.basename(video)
  }
}

export const loadSubtitles = (projectId) => {
  const file = selectFile([{ extensions: ['srt'], name: 'Subtitles' }])
  if (!file) return null

  const vttPath = path.join(getDataPath(projectId), 'subtitles.vtt')
  fs.createReadStream(file)
    .pipe(parse())
    .pipe(stringify({ format: 'WebVTT' }))
    .pipe(fs.createWriteStream(vttPath))
  return 'app://' + vttPath
}

export const terminateJob = (channel, jobId) => {
  jobManager.terminateJob(jobId)
  jobManager.sendJobsUpdate(channel)
}

export const loadStore = (name, id) => {
  const storePath = id ? getStorePath(id, name) : getStorePath('', 'meta')
  try {
    const content = fs.readFileSync(storePath, 'utf8')
    return JSON.parse(content)
  } catch {
    return null
  }
}

export const saveStore = (name, store) => {
  const dataPath = getDataPath(store.id || '')
  fs.mkdirSync(dataPath, { recursive: true })

  const storePath = name === 'meta' ? getStorePath('', 'meta') : getStorePath(store.id, name)
  fs.writeFileSync(storePath, JSON.stringify(store))
}

const probeVideo = (videoPath) =>
  new Promise((resolve, reject) => {
    const worker = videoInfoWorker({ workerData: videoPath })
    worker.on('message', resolve)
    worker.on('error', reject)
  })

// Opening a project should not wait long on a slow or disconnected drive
const VIDEO_SIZE_TIMEOUT_MS = 5000

// Resolves with the video info, or null if it can't be read in time
const readVideoInfo = (videoPath) =>
  new Promise((resolve) => {
    const worker = videoInfoWorker({ workerData: videoPath })
    const timer = setTimeout(() => {
      worker.terminate()
      resolve(null)
    }, VIDEO_SIZE_TIMEOUT_MS)
    const finish = (result) => {
      clearTimeout(timer)
      resolve(result)
    }
    worker.on('message', finish)
    worker.on('error', () => finish(null))
    worker.on('exit', () => finish(null))
  })

// A project stores its video's size when it is created or imported. That size
// can be wrong: older versions ignored rotation, and imported projects carry the
// size from the machine they were exported on. Re-read it from the video file.
const withCurrentVideoSize = async (store) => {
  const videoPath = store?.video?.replace('app://', '')
  if (!videoPath) return store

  const video = await readVideoInfo(videoPath)
  if (!video || video.error || !(video.width > 0 && video.height > 0)) return store
  if (video.width === store.width && video.height === store.height) return store
  return { ...store, height: video.height, width: video.width }
}

export const loadProjectStore = (name, id) => {
  const store = loadStore(name, id)
  return name === 'main' ? withCurrentVideoSize(store) : store
}

// Shows an error and returns false if the video's codec can't be decoded
const checkCodecSupported = (codecName) => {
  if (!UNSUPPORTED_CODECS.includes(codecName?.toLowerCase())) return true
  dialog.showMessageBoxSync({
    buttons: ['OK'],
    detail:
      'This video is encoded with AV1, which VIAN does not support.\n\n' +
      'To use this video, re-encode it as H.264 (for example with HandBrake or ffmpeg) and ' +
      'open the re-encoded file instead.',
    message: 'This video uses the AV1 codec.',
    title: 'Unsupported video codec',
    type: 'error'
  })
  return false
}

export const runShotBoundaryDetection = async (channel, videoPath, projectId) => {
  const filePath = videoPath.replace('app://', '')
  const video = await probeVideo(filePath)
  if (!checkCodecSupported(video.codecName)) return

  const worker = shotBoundaryWorker({ workerData: filePath })
  const job = jobManager.createWorkerJob(channel, 'shotboundary-detection', worker, projectId)

  worker.on('message', (data) => {
    jobManager.updateJobStatus(channel, job.id, data.status)
    if (data.status === 'DONE') {
      channel.sender.send('shotboundary-detected', data.shots)
    }
  })
}

export const runScreenshotsGeneration = (channel, videoPath, frames, videoId) => {
  const dataPath = path.join(getDataPath(videoId), 'screenshots')
  fs.mkdirSync(dataPath, { recursive: true })

  const worker = screenshotsGenerationWorker({
    workerData: { directory: dataPath, frames, videoPath: videoPath.replace('app://', '') }
  })
  const job = jobManager.createWorkerJob(channel, 'screenshots-generation', worker, videoId)

  worker.on('message', (data) => {
    jobManager.updateJobStatus(channel, job.id, data.status)
    if (data.status === 'DONE') {
      channel.sender.send('screenshots-generated', data.data)
    }
  })
}

export const runScreenshotGeneration = (channel, videoPath, frame, videoId) => {
  const dataPath = path.join(getDataPath(videoId), 'screenshots')
  fs.mkdirSync(dataPath, { recursive: true })

  const worker = screenshotGenerationWorker({
    workerData: { directory: dataPath, frame, videoPath: videoPath.replace('app://', '') }
  })
  const job = jobManager.createWorkerJob(channel, 'screenshot-generation', worker, videoId)

  worker.on('message', (data) => {
    jobManager.updateJobStatus(channel, job.id, 'DONE')
    channel.sender.send('screenshot-generated', data.data)
  })
}

export const getVideoInfo = (channel, videoPath, projectId) => {
  const worker = videoInfoWorker({ workerData: videoPath.replace('app://', '') })
  const job = jobManager.createWorkerJob(channel, 'video-info', worker, projectId)

  return new Promise((resolve) => {
    worker.on('message', (data) => {
      jobManager.updateJobStatus(channel, job.id, 'DONE')
      if (data.error === 'no-video-track') {
        const filePath = videoPath.replace('app://', '')
        const choice = dialog.showMessageBoxSync({
          buttons: ['OK', 'Report a bug'],
          cancelId: 0,
          defaultId: 0,
          message: 'This file could not be read as a video.',
          title: 'Unable to open video',
          type: 'error'
        })
        if (choice === 1) {
          openBugReport(
            job.type,
            describeVideo([
              ['extension', path.extname(filePath)],
              ['file size', `${Math.round(fs.statSync(filePath).size / 1e6)} MB`]
            ]),
            data.reason || 'The video reader could not open the file as a video.'
          )
        }
        resolve(false)
        return
      }
      if (!checkCodecSupported(data.codecName)) {
        resolve(false)
        return
      }
      channel.sender.send('video-info', data)
      resolve(true)
    })
  })
}

export const exportScreenshot = (channel, projectId, screenshot, associatedAnnotations) => {
  const location = dialog.showSaveDialogSync(null, {
    defaultPath: 'screenshot.zip',
    title: 'Select Export Location'
  })
  if (location === '') return

  const worker = exportScreenshotWorker({
    workerData: { associatedAnnotations, location, screenshot, storePath: getDataPath(projectId) }
  })
  const job = jobManager.createWorkerJob(channel, 'export-screenshot', worker, projectId)

  worker.on('message', () => {
    jobManager.updateJobStatus(channel, job.id, 'DONE')
  })
}

export const exportScreenshots = (channel, projectId, frames, timelineIds) => {
  const meta = loadStore('meta')
  const projectName = meta?.projects?.find((p) => p.id === projectId)?.name
  const defaultName = projectName ? `${path.parse(projectName).name}_screenshots` : 'screenshots'

  const location = dialog.showSaveDialogSync(null, {
    defaultPath: `${defaultName}.zip`,
    title: 'Select export location'
  })
  if (location === '') return

  const worker = exportScreenshotsWorker({
    workerData: { frames, location, storePath: getDataPath(projectId), timelineIds }
  })
  const job = jobManager.createWorkerJob(channel, 'export-screenshots', worker, projectId)

  worker.on('message', () => {
    jobManager.updateJobStatus(channel, job.id, 'DONE')
  })
}

export const exportAnnotations = (channel, projectId, includeScreenshots, timelineIds) => {
  const location = dialog.showSaveDialogSync(null, {
    defaultPath: includeScreenshots ? 'annotations.zip' : 'annotations.csv',
    title: 'Select export location'
  })
  if (!location) return

  const worker = exportAnnotationsWorker({
    workerData: { includeScreenshots, location, storePath: getDataPath(projectId), timelineIds }
  })
  const job = jobManager.createWorkerJob(channel, 'export-annotations', worker, projectId)

  worker.on('message', () => {
    jobManager.updateJobStatus(channel, job.id, 'DONE')
  })
}

export const exportMediaPkg = (channel, projectId, timelineIds) => {
  const meta = loadStore('meta')
  const projectName = meta?.projects?.find((p) => p.id === projectId)?.name
  const defaultName = projectName ? path.parse(projectName).name : 'corpus'

  const location = dialog.showSaveDialogSync(null, {
    defaultPath: `${defaultName}.mediapkg`,
    title: 'Select export location'
  })
  if (!location) return

  const worker = exportMediaPkgWorker({
    workerData: { location, storePath: getDataPath(projectId), timelineIds, videoId: projectId }
  })
  const job = jobManager.createWorkerJob(channel, 'export-mediapkg', worker, projectId)

  worker.on('message', () => {
    jobManager.updateJobStatus(channel, job.id, 'DONE')
  })
}

export const exportProject = (channel, projectId) => {
  const location = dialog.showSaveDialogSync(null, {
    defaultPath: 'vian_project.zip',
    title: 'Select export location'
  })
  if (location === '' || location === 'undefined') return
  const projectPath = getDataPath(projectId)

  const worker = exportProjectWorker({ workerData: { location, projectPath } })
  const job = jobManager.createWorkerJob(channel, 'export-project', worker, projectId)

  worker.on('message', () => {
    jobManager.updateJobStatus(channel, job.id, 'DONE')
  })
}

// A failed import has no project page to show its error, so offer the log here
const reportImportFailure = (zipFile, error) => {
  const details = (error.stack || error.message).replaceAll(app.getPath('home'), '~')
  const choice = dialog.showMessageBoxSync({
    buttons: ['OK', 'Save error log', 'Report a bug'],
    cancelId: 0,
    defaultId: 0,
    detail: error.message,
    message: 'The project could not be imported.',
    title: 'Import failed',
    type: 'error'
  })

  if (choice === 1) {
    const location = dialog.showSaveDialogSync(null, {
      defaultPath: 'vian-import-error.log',
      title: 'Save error log'
    })
    if (!location) return
    const size = fs.statSync(zipFile, { throwIfNoEntry: false })?.size ?? 'unknown'
    const log = [
      'VIAN import error log',
      `Time: ${new Date().toISOString()}`,
      `Version: ${app.getVersion()}`,
      `System: ${process.platform} ${process.getSystemVersion()} (${process.arch})`,
      `Project file: ${path.basename(zipFile)}`,
      `Project file size: ${size} bytes`,
      '',
      'Error:',
      details,
      ''
    ].join('\n')
    fs.writeFileSync(location, log, 'utf8')
  } else if (choice === 2) {
    openBugReport('import-project', [], details)
  }
}

// Returns a description of how the video differs from the project's, or null if they match
const describeVideoMismatch = (project, video) => {
  if (video.error) return 'The selected file could not be read as a video.'
  const fpsDiffers = Math.abs(video.fps - project.fps) > FPS_TOLERANCE
  const lengthDiffers =
    Math.abs(video.numFrames - project.numFrames) > project.numFrames * FRAME_COUNT_TOLERANCE
  if (!fpsDiffers && !lengthDiffers) return null
  return [
    `Project: ${project.fps} fps, ${project.numFrames} frames`,
    `Video: ${video.fps} fps, ${video.numFrames} frames`
  ].join('\n')
}

// The import never reads the video, so a wrong one would silently misalign everything
const confirmVideoMatches = async (projectId, videoFile) => {
  const project = loadStore('main', projectId)
  const video = await probeVideo(videoFile)
  if (!video.error && !checkCodecSupported(video.codecName)) return false
  const mismatch = describeVideoMismatch(project, video)
  if (!mismatch) return true

  const choice = dialog.showMessageBoxSync({
    buttons: ['Import anyway', 'Cancel'],
    cancelId: 1,
    defaultId: 1,
    detail: `${mismatch}\n\nAnnotations and screenshots may not line up with this video.`,
    message: 'The video does not seem to match this project.',
    title: 'Video mismatch',
    type: 'warning'
  })
  return choice === 0
}

export const importProject = (channel, videoFile, zipFile) => {
  const dataPath = path.join(app.getPath('userData'), DATA_DIR)
  const worker = importProjectWorker({ workerData: { dataPath, videoFile, zipFile } })
  const job = jobManager.createWorkerJob(channel, 'import-project', worker)

  worker.on('message', async (data) => {
    const matches = await confirmVideoMatches(data.id, videoFile).catch((error) => {
      // Not being able to check shouldn't block the import
      console.error('Video check failed:', error)
      return true
    })
    if (!matches) {
      fs.rmSync(getDataPath(data.id), { force: true, recursive: true })
      jobManager.updateJobStatus(channel, job.id, 'CANCELED')
      return
    }
    jobManager.updateJobStatus(channel, job.id, 'DONE')
    channel.sender.send('imported-project', data)
  })
  worker.on('error', (error) => reportImportFailure(zipFile, error))
}

// The mediapkg import worker reports screenshots timelines with placeholder
// (frame-only) entries — it can't generate the actual images itself, since
// combining parquet-wasm and the native video-reader addon in one worker
// thread segfaults Electron. Generate them here instead, via the same
// dedicated worker runScreenshotsGeneration() uses, then patch the
// already-written undoable.json with the real image/thumbnail paths.
const generateImportedScreenshots = (projectId, videoFile, screenshotJobs) => {
  if (screenshotJobs.length === 0) return Promise.resolve()

  const screenshotsDir = path.join(getDataPath(projectId), 'screenshots')
  fs.mkdirSync(screenshotsDir, { recursive: true })

  const jobs = screenshotJobs.map(
    ({ timelineId, frames }) =>
      new Promise((resolve, reject) => {
        const worker = screenshotsGenerationWorker({
          workerData: { directory: screenshotsDir, frames, videoPath: videoFile }
        })
        worker.on('message', (data) => {
          if (data.status === 'DONE') resolve({ screenshots: data.data, timelineId })
          else reject(new Error(`Screenshot generation ${data.status} for imported project`))
        })
      })
  )

  return Promise.all(jobs).then((results) => {
    const storePath = getStorePath(projectId, 'undoable')
    const undoableStore = JSON.parse(fs.readFileSync(storePath, 'utf8'))
    for (const { timelineId, screenshots } of results) {
      const timeline = undoableStore.timelines.find((t) => t.id === timelineId)
      const byFrame = new Map(screenshots.map((s) => [s.frame, s]))
      timeline.data.forEach((entry) => {
        const generated = byFrame.get(entry.frame)
        if (generated) {
          entry.image = generated.image
          entry.thumbnail = generated.thumbnail
        }
      })
    }
    fs.writeFileSync(storePath, JSON.stringify(undoableStore), 'utf8')
  })
}

export const importMediaPkg = (channel, videoFile, mediaPkgFile) => {
  const dataPath = path.join(app.getPath('userData'), DATA_DIR)
  const worker = importMediaPkgWorker({ workerData: { dataPath, mediaPkgFile, videoFile } })
  const job = jobManager.createWorkerJob(channel, 'import-mediapkg', worker)

  worker.on('message', ({ id, name, screenshotJobs }) => {
    generateImportedScreenshots(id, videoFile, screenshotJobs).then(() => {
      jobManager.updateJobStatus(channel, job.id, 'DONE')
      channel.sender.send('imported-project', { id, name })
    })
  })
}

export const listMediaPkgTracks = (mediaPkgFile) =>
  new Promise((resolve, reject) => {
    const worker = listMediaPkgTracksWorker({ workerData: { mediaPkgFile } })
    worker.on('message', resolve)
    worker.on('error', reject)
  })

// Returns true if the imported tracks fit the project's video, or the user chose to continue
const confirmDurationMatches = (project, durationSeconds) => {
  if (typeof durationSeconds !== 'number') return true
  const projectSeconds = project.numFrames / project.fps
  if (Math.abs(durationSeconds - projectSeconds) <= projectSeconds * FRAME_COUNT_TOLERANCE) {
    return true
  }
  const choice = dialog.showMessageBoxSync({
    buttons: ['Import anyway', 'Cancel'],
    cancelId: 1,
    defaultId: 1,
    detail:
      `Project video: ${projectSeconds.toFixed(1)} seconds\n` +
      `Imported tracks: ${durationSeconds.toFixed(1)} seconds\n\n` +
      'The imported annotations may not line up with this video.',
    message: 'The imported tracks do not match the length of the video.',
    title: 'Length mismatch',
    type: 'warning'
  })
  return choice === 0
}

export const importMediaPkgIntoProject = (channel, projectId, mediaPkgFile, trackNames) => {
  const mainStore = loadStore('main', projectId)
  const worker = importMediaPkgTracksWorker({
    workerData: { fps: mainStore.fps, mediaPkgFile, trackNames }
  })
  const job = jobManager.createWorkerJob(channel, 'import-mediapkg-tracks', worker, projectId)

  worker.on('message', ({ durationSeconds, timelines, vocabularies, screenshotJobs }) => {
    if (!confirmDurationMatches(mainStore, durationSeconds)) {
      jobManager.updateJobStatus(channel, job.id, 'CANCELED')
      return
    }
    const storePath = getStorePath(projectId, 'undoable')
    const undoableStore = JSON.parse(fs.readFileSync(storePath, 'utf8'))

    const existingNames = new Set(undoableStore.timelines.map((t) => t.name))
    timelines.forEach((timeline) => {
      if (existingNames.has(timeline.name)) timeline.name += ' (Imported)'
      existingNames.add(timeline.name)
    })

    undoableStore.timelines.push(...timelines)
    undoableStore.vocabularies.push(...vocabularies)
    fs.writeFileSync(storePath, JSON.stringify(undoableStore), 'utf8')

    generateImportedScreenshots(
      projectId,
      mainStore.video.replace('app://', ''),
      screenshotJobs
    ).then(() => {
      jobManager.updateJobStatus(channel, job.id, 'DONE')
    })
  })
}

export const cleanUp = () => {
  const worker = cleanUpWorker({
    type: 'module',
    workerData: getDataPath()
  })

  worker.on('error', console.error)
}
