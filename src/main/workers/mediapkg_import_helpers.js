const mava = require('mava-exchange-js')
import { buildScalarDataFromSamples } from '../../shared/scalar_timeline'

// VIAN's own track metadata, stored in its tool_data_model entry
// Tracks whose definition passes mava-exchange's track check, as
// [trackName, track] pairs. A malformed track is skipped with a warning
// rather than failing the whole import.
export const readableTracks = (manifest, tracks) =>
  Object.entries(tracks).filter(([trackName]) => {
    try {
      mava.trackDef(manifest, trackName)
      return true
    } catch (err) {
      console.warn(`Skipping track: ${err.message}`)
      return false
    }
  })

export const vianMetadata = (track) => track.tool_data_model?.vian || {}

export const buildShotsTimeline = (name, track, fps) => ({
  data: track.rows.map((r) => ({
    annotation: r.annotations || '',
    end: Math.round(r.end_seconds * fps),
    id: crypto.randomUUID(),
    start: Math.round(r.start_seconds * fps),
    vocabAnnotation: []
  })),
  hidden: false,
  id: crypto.randomUUID(),
  locked: false,
  name,
  type: 'shots',
  vocabulary: null
})

export const buildScalarTimeline = (name, track, fps) => {
  const valueColumn = Object.keys(track.dimensions || {})[0]
  const samples = track.rows.map((r) => ({ time: r.start_seconds, value: r[valueColumn] }))
  const knownInterval = track.sampling_interval_seconds || (fps ? 1 / fps : null)
  const { data, fps: sampleFps } = buildScalarDataFromSamples(samples, knownInterval)
  return {
    data,
    fps: sampleFps,
    id: crypto.randomUUID(),
    name,
    type: 'scalar'
  }
}

// Image/thumbnail are filled in later, once screenshots_generation_worker
// has actually produced the files — see generateImportedScreenshots() in
// api_functions.js.
export const buildScreenshotsTimeline = (name, track, fps) => {
  const frames = track.rows.map((r) => Math.round(r.start_seconds * fps))
  return {
    data: frames.map((frame) => ({
      frame,
      id: crypto.randomUUID(),
      image: null,
      thumbnail: null
    })),
    id: crypto.randomUUID(),
    name,
    type: 'screenshots'
  }
}

// Tags were exported as `categoryName/tagName` strings (see
// buildVocabIndex() in annotation_export_helpers.js) since AnnotationListSeries
// has no column for category hierarchy — split them back apart here so the
// rebuilt vocabulary keeps its original categories instead of one flat list.
const parseTag = (raw) => {
  const idx = raw.indexOf('/')
  if (idx === -1) return { categoryName: 'Tags', tagName: raw }
  return { categoryName: raw.slice(0, idx), tagName: raw.slice(idx + 1) }
}

const addCategory = (vocabulary, name) => {
  const category = { id: crypto.randomUUID(), name, tags: [] }
  vocabulary.categories.push(category)
  return category
}

// A vocabulary rebuilt from the structure saved on export, with new ids
const restoreVocabulary = (name, saved) => ({
  categories: (saved.categories || []).map((c) => ({
    id: crypto.randomUUID(),
    name: c.name,
    tags: (c.tags || []).map((tagName) => ({ id: crypto.randomUUID(), name: tagName }))
  })),
  id: crypto.randomUUID(),
  name
})

// Links the tags track's parent timeline to a vocabulary and tags its
// segments. savedVocabularies maps exported vocabulary ids to the
// vocabularies built from them, so timelines that shared one share it again.
export const applyTags = (track, shotsTimelines, vocabularies, savedVocabularies) => {
  const parent = shotsTimelines.get(track.parent)
  if (!parent) return

  const name = vianMetadata(track).name || track.parent
  const saved = vianMetadata(track).vocabulary
  let vocabulary = saved && savedVocabularies.get(saved.id)
  if (!vocabulary) {
    vocabulary = saved
      ? restoreVocabulary(name, saved)
      : { categories: [], id: crypto.randomUUID(), name }
    vocabularies.push(vocabulary)
    if (saved) savedVocabularies.set(saved.id, vocabulary)
  }
  parent.vocabulary = vocabulary.id

  // "category/tag" -> tag id; when two tags share a name, the first is used
  const tagIds = new Map()
  for (const category of vocabulary.categories) {
    for (const tag of category.tags) {
      const key = `${category.name}/${tag.name}`
      if (!tagIds.has(key)) tagIds.set(key, tag.id)
    }
  }

  track.rows.forEach((row, i) => {
    const segment = parent.data[i]
    if (!segment) return
    segment.vocabAnnotation = (row.annotations || []).map((raw) => {
      if (!tagIds.has(raw)) {
        // A tag missing from the vocabulary, e.g. written by another tool
        const { categoryName, tagName } = parseTag(raw)
        const category =
          vocabulary.categories.find((c) => c.name === categoryName) ||
          addCategory(vocabulary, categoryName)
        const tag = { id: crypto.randomUUID(), name: tagName }
        category.tags.push(tag)
        tagIds.set(raw, tag.id)
      }
      return tagIds.get(raw)
    })
  })
}
