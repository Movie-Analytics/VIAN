const { workerData, parentPort } = require('worker_threads')
// VIAN-specific glue lives here; the generic writer/track builders live in
// libs/mava-exchange-js (linked via a `file:` dependency, not a relative
// path — the main-process build flattens src/main/workers/* into out/main/*,
// which breaks relative paths into libs/) so that package can be extracted
// on its own later.
const mava = require('mava-exchange-js')
import {
  buildVocabIndex,
  makeUniqueNamer,
  readVianStore,
  sortedByStart,
  tagCategoryLabel
} from './annotation_export_helpers'

// Row objects below are keyed by mava-exchange's spec column names
// (start_seconds, end_seconds, annotations), not VIAN's own naming
// convention. VIAN's own track metadata goes in each track's
// tool_data_model under the `vian` key — see libs/mava-exchange-js/README.md.
/* eslint-disable camelcase */

const addShotsTimeline = (writer, videoId, timeline, fps, vocabIndex, vocabularies, trackName) => {
  const segments = sortedByStart(timeline)
  const name = trackName(timeline.name, timeline.id)
  const rows = segments.map((s) => ({
    annotations: s.annotation || '',
    end_seconds: s.end / fps,
    start_seconds: s.start / fps
  }))
  writer.addTrack(
    videoId,
    mava.annotationSeries({
      description: `Shots timeline '${timeline.name}'`,
      name,
      toolDataModel: { vian: { name: timeline.name } }
    }),
    rows
  )

  const vocabulary = vocabularies.find((v) => v.id === timeline.vocabulary)
  if (!vocabulary) return

  const { tagInfo } = vocabIndex
  const tagRows = segments.map((s) => ({
    annotations: (s.vocabAnnotation || [])
      .map((id) => tagCategoryLabel(tagInfo, id))
      .filter(Boolean),
    end_seconds: s.end / fps,
    start_seconds: s.start / fps
  }))
  writer.addTrack(
    videoId,
    mava.annotationListSeries({
      description: `Vocabulary tags for '${timeline.name}'`,
      name: `${name}_tags`,
      parent: name,
      toolDataModel: {
        vian: {
          name: vocabulary.name,
          // The whole vocabulary, so unused categories and tags survive and
          // timelines sharing it share it again on import
          vocabulary: {
            categories: (vocabulary.categories || []).map((c) => ({
              name: c.name,
              tags: (c.tags || []).map((t) => t.name)
            })),
            id: vocabulary.id
          }
        }
      }
    }),
    tagRows
  )
}

const addScalarTimeline = (writer, videoId, timeline, fps, trackName) => {
  // A scalar timeline's own sample rate (from its TSV import) may differ
  // from the video's fps.
  const sampleFps = timeline.fps || fps
  const name = trackName(timeline.name, timeline.id)
  // TSV-imported scalar timelines can have gaps, stored as null slots; skip
  // them rather than writing a row with no value.
  const rows = timeline.data
    .map((value, i) => ({ start_seconds: i / sampleFps, value }))
    .filter((r) => r.value !== null)
  writer.addTrack(
    videoId,
    mava.observationSeries({
      description: `Scalar timeline '${timeline.name}'`,
      dimensions: [mava.dimensionSpec('value', timeline.name)],
      name,
      samplingInterval: 1 / sampleFps,
      toolDataModel: { vian: { name: timeline.name } }
    }),
    rows
  )
}

const addScreenshotsTimeline = (writer, videoId, timeline, fps, trackName) => {
  const shots = timeline.data.slice().sort((a, b) => a.frame - b.frame)
  const name = trackName(timeline.name, timeline.id)
  const rows = shots.map((s) => ({
    annotations: '',
    end_seconds: (s.frame + 1) / fps,
    start_seconds: s.frame / fps
  }))
  writer.addTrack(
    videoId,
    mava.annotationSeries({
      description: `Screenshots timeline '${timeline.name}'`,
      name,
      toolDataModel: { vian: { kind: 'screenshots', name: timeline.name } }
    }),
    rows
  )
}

const exportMediaPkg = async (storePath, location, videoId, timelineIds) => {
  const { mainStore, undoableStore } = readVianStore(storePath)
  const { fps } = mainStore

  const finalLocation = location.endsWith('.mediapkg') ? location : `${location}.mediapkg`
  const writer = new mava.MediaPackageWriter(finalLocation, {
    description: `Exported from VIAN project '${videoId}'`
  })

  writer.addVideo(videoId, (mainStore.video || '').replace('app://', ''), {
    durationSeconds: mainStore.videoDuration,
    fps,
    height: mainStore.height,
    width: mainStore.width
  })

  const vocabularies = undoableStore.vocabularies || []
  const vocabIndex = buildVocabIndex(vocabularies)
  const trackName = makeUniqueNamer()

  const timelines = timelineIds
    ? (undoableStore.timelines || []).filter((t) => timelineIds.includes(t.id))
    : undoableStore.timelines || []

  for (const timeline of timelines) {
    if (timeline.type === 'shots') {
      addShotsTimeline(writer, videoId, timeline, fps, vocabIndex, vocabularies, trackName)
    } else if (timeline.type === 'scalar') {
      addScalarTimeline(writer, videoId, timeline, fps, trackName)
    } else if (timeline.type.startsWith('screenshots')) {
      addScreenshotsTimeline(writer, videoId, timeline, fps, trackName)
    }
  }

  await writer.write()
}

console.log('Started mediapkg export worker')

exportMediaPkg(
  workerData.storePath,
  workerData.location,
  workerData.videoId,
  workerData.timelineIds
)
  .then(() => {
    parentPort.postMessage(true)
  })
  .catch((err) => {
    throw err
  })
