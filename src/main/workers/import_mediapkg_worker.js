// Deliberately does NOT touch the native video-reader addon (used to
// regenerate screenshot frames) — combining parquet-wasm (via
// mava-exchange-js) and that addon in the same worker thread reliably
// segfaults the whole Electron process. Screenshot generation happens in a
// separate, dedicated worker instead — see importMediaPkg() in
// api_functions.js, which calls this worker first, then spawns
// screenshots_generation_worker per screenshots timeline this worker reports.
const { workerData, parentPort } = require('worker_threads')
const fs = require('fs')
const path = require('path')
const mava = require('mava-exchange-js')

import {
  applyTags,
  buildScalarTimeline,
  buildScreenshotsTimeline,
  buildShotsTimeline,
  readableTracks,
  vianMetadata
} from './mediapkg_import_helpers'

const importMediaPkg = async (videoPath, mediaPkgPath, dataPath) => {
  const pkg = await mava.readMediaPackage(mediaPkgPath)
  const video = pkg.videos[0]
  if (!video) throw new Error('No video found in mediapkg')

  const id = crypto.randomUUID()
  const projectPath = path.join(dataPath, id)
  fs.mkdirSync(projectPath, { recursive: true })

  const fps = video.fps || 25
  const shotsTimelines = new Map()
  const listTracks = []
  const timelines = []
  const vocabularies = []
  const screenshotJobs = []

  for (const [trackName, track] of readableTracks(pkg.manifest, video.tracks)) {
    const displayName = vianMetadata(track).name || trackName
    if (track.type === mava.MAVA_TYPES.ANNOTATION && vianMetadata(track).kind === 'screenshots') {
      const timeline = buildScreenshotsTimeline(displayName, track, fps)
      timelines.push(timeline)
      screenshotJobs.push({
        frames: timeline.data.map((s) => s.frame),
        timelineId: timeline.id
      })
    } else if (track.type === mava.MAVA_TYPES.ANNOTATION) {
      const timeline = buildShotsTimeline(displayName, track, fps)
      shotsTimelines.set(trackName, timeline)
      timelines.push(timeline)
    } else if (track.type === mava.MAVA_TYPES.OBSERVATION) {
      timelines.push(buildScalarTimeline(displayName, track, fps))
    } else if (track.type === mava.MAVA_TYPES.ANNOTATION_LIST) {
      listTracks.push(track)
    }
  }

  const savedVocabularies = new Map()
  listTracks.forEach((track) => applyTags(track, shotsTimelines, vocabularies, savedVocabularies))

  const mainStore = {
    fps,
    height: video.height ?? null,
    id,
    numFrames:
      video.fps && video.duration_seconds ? Math.round(video.duration_seconds * video.fps) : null,
    video: 'app://' + videoPath,
    videoDuration: video.duration_seconds ?? null,
    width: video.width ?? null
  }
  const undoableStore = {
    id,
    subtitles: null,
    subtitlesVisible: true,
    timelines,
    vocabularies
  }

  fs.writeFileSync(path.join(projectPath, 'main.json'), JSON.stringify(mainStore), 'utf8')
  fs.writeFileSync(path.join(projectPath, 'undoable.json'), JSON.stringify(undoableStore), 'utf8')

  return { id, name: path.basename(mediaPkgPath), screenshotJobs }
}

console.log('Started mediapkg import worker')

importMediaPkg(workerData.videoFile, workerData.mediaPkgFile, workerData.dataPath)
  .then((result) => {
    parentPort.postMessage(result)
  })
  .catch((err) => {
    throw err
  })
