import { defineStore } from 'pinia'
import { toRaw } from 'vue'

import { parseEafAnnotations, parseTsvAnnotations } from '@renderer/importexport'
import api from '@renderer/api'
import { useMainStore } from './main'
import { useTempStore } from './temp'
import { useUndoStore } from './undo'

// Vocabulary names are compared ignoring case and surrounding whitespace
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()

export const useUndoableStore = defineStore('undoable', {
  state: () => ({
    id: null,
    subtitles: null,
    subtitlesVisible: true,
    timelines: [],
    vocabularies: []
  }),
  /* eslint-disable-next-line vue/sort-keys */
  getters: {
    getSegmentForId: (state) => (timelineId, segmentId) => {
      const timeline = state.getTimelineById(timelineId)
      return timeline.data.find((s) => s.id === segmentId)
    },
    getTimelineById: (state) => (id) => {
      return state.timelines.find((t) => t.id === id)
    },
    screenshotTimelines: (state) => state.timelines.filter((t) => t.type.startsWith('screenshot')),
    shotTimelines: (state) => state.timelines.filter((t) => t.type === 'shots'),
    vocabById: (state) =>
      new Map(
        state.vocabularies.flatMap((vocab) => [
          [vocab.id, vocab],
          ...vocab.categories.flatMap((category) => [
            [category.id, category],
            ...category.tags.map((tag) => [tag.id, tag])
          ])
        ])
      ),
    // True if another category in the same vocabulary, or another tag in the
    // same category, already has this name
    vocabularyNameTaken: (state) => (id, name) => {
      const taken = (items) => items.some((i) => i.id !== id && sameName(i.name, name))
      for (const vocab of state.vocabularies) {
        if (vocab.categories.some((c) => c.id === id)) return taken(vocab.categories)
        for (const category of vocab.categories) {
          if (category.tags.some((t) => t.id === id)) return taken(category.tags)
        }
      }
      return false
    }
  },
  /* eslint-disable-next-line vue/sort-keys */
  actions: {
    addNewTimeline() {
      this.timelines.push({
        data: [],
        hidden: false,
        id: crypto.randomUUID(),
        locked: false,
        name: 'Track ' + (this.timelines.length + 1),
        type: 'shots',
        vocabulary: null
      })
    },
    addShotToNth(n, start, end) {
      const data = this.timelines[n].data.slice()
      data.push({
        annotation: '',
        end: Math.round(end),
        id: crypto.randomUUID(),
        start: Math.round(start),
        vocabAnnotation: []
      })
      data.sort((a, b) => a.start - b.start)
      this.timelines[n].data = data
    },
    addVocabAnnotation(shotId, tagId) {
      for (const timeline of this.timelines) {
        if (timeline.type === 'shots') {
          const shot = timeline.data.find((s) => s.id === shotId)
          if (shot && shot.vocabAnnotation.includes(tagId)) {
            shot.vocabAnnotation = shot.vocabAnnotation.filter((t) => t !== tagId)
            return
          }
          if (shot && !shot.vocabAnnotation.includes(tagId)) {
            shot.vocabAnnotation.push(tagId)
            return
          }
        }
      }
    },
    addVocabulary(name) {
      const id = crypto.randomUUID()
      this.vocabularies.push({
        id,
        name,
        tags: []
      })
      return id
    },
    addVocabularyTag(vocabId, name) {
      const id = crypto.randomUUID()
      this.vocabularies
        .find((v) => v.id === vocabId)
        .tags.push({
          id,
          name
        })
      return id
    },
    changeShotBoundaries(shotId, start, end) {
      for (const timeline of this.timelines) {
        if (timeline.type === 'shots') {
          const shot = timeline.data.find((s) => s.id === shotId)
          if (shot) {
            shot.start = start
            shot.end = end
            return
          }
        }
      }
    },
    deleteSegments(timelineId, segmentIds) {
      const timeline = this.getTimelineById(timelineId)
      timeline.data = timeline.data.filter((s) => !segmentIds.includes(s.id))
      useTempStore().validateSelectedSegments()
    },
    deleteTimeline(id) {
      this.timelines = this.timelines.filter((t) => t.id !== id)
      useTempStore().validateSelectedSegments()
    },
    deleteVocabulary(id) {
      this.vocabularies = this.vocabularies.filter((v) => v.id !== id)
    },
    deleteVocabularyTag(vocabId, tagId) {
      const vocab = this.vocabularies.find((v) => v.id === vocabId)
      vocab.tags = vocab.tags.filter((t) => t.id !== tagId)
    },
    duplicateTimeline(id, withAnnotations = true) {
      const timeline = this.getTimelineById(id)
      const newTimeline = JSON.parse(JSON.stringify(timeline))
      newTimeline.data.forEach((d) => {
        d.id = crypto.randomUUID()
        if (!withAnnotations) {
          d.annotation = ''
          d.vocabAnnotation = []
        }
      })
      newTimeline.id = crypto.randomUUID()
      newTimeline.name += ' (copy)'
      this.timelines.push(newTimeline)
    },
    duplicateVocabulary(id) {
      const vocab = this.vocabularies.find((v) => v.id === id)
      const newVocab = JSON.parse(JSON.stringify(vocab))
      newVocab.id = crypto.randomUUID()
      newVocab.name += ' (copy)'
      newVocab.categories.forEach((c) => {
        c.id = crypto.randomUUID()
        c.tags.forEach((t) => {
          t.id = crypto.randomUUID()
        })
      })
      this.vocabularies.push(newVocab)
    },
    generateScreenshot(frame) {
      api.runScreenshotGeneration(useMainStore().video, frame, this.id)
    },
    generateScreenshots(frames) {
      api.runScreenshotsGeneration(useMainStore().video, frames, this.id)
    },
    importAnnotations() {
      const fileInput = document.createElement('input')
      fileInput.type = 'file'
      fileInput.accept = '.eaf'
      fileInput.addEventListener('change', (event) => {
        const [file] = event.target.files
        if (!file) return

        const reader = new FileReader()
        reader.onload = (e) => {
          const content = e.target.result
          this.timelines = this.timelines.concat(parseEafAnnotations(content))
        }
        reader.readAsText(file)
      })
      fileInput.click()
    },
    importTibava() {
      const fileInput = document.createElement('input')
      fileInput.type = 'file'
      fileInput.accept = '.tsv'
      fileInput.addEventListener('change', (event) => {
        const [file] = event.target.files
        if (!file) return

        const reader = new FileReader()
        reader.onload = (e) => {
          const content = e.target.result
          if (content !== null) {
            this.timelines.push({
              id: crypto.randomUUID(),
              name: file.name,
              ...parseTsvAnnotations(content)
            })
          }
        }
        reader.readAsText(file)
      })
      fileInput.click()
    },
    initialize() {
      this.$subscribe((mutation, state) => {
        setTimeout(() => {
          if (state.id === null || mutation.events?.key === 'id') return
          const copyState = JSON.parse(JSON.stringify(state))
          api.saveStore('undoable', copyState)

          useUndoStore().push('undoable', copyState)
        }, 0)
      })

      api.onScreenshotsGeneration(this.onScreenshotsGeneration)
      api.onScreenshotGeneration(this.onScreenshotGeneration)
      api.onShotBoundaryDetection(this.onShotBoundaryDetection)
    },
    linkTimelineToVocabulary(timelineId, vocabId) {
      const timeline = this.getTimelineById(timelineId)
      timeline.vocabulary = vocabId
      timeline.data.forEach((s) => {
        s.vocabAnnotation = []
      })
    },
    async loadStore(projectId) {
      const state = await api.loadStore('undoable', projectId)
      if (state === null) {
        this.id = projectId
      } else {
        this.$patch(state)
      }
    },
    async loadSubtitles() {
      this.subtitles = await api.loadSubtitles(this.id)
      return this.subtitles
    },
    mergeSegments(timelineId, segmentIds, annotation = null) {
      const timeline = this.getTimelineById(timelineId)
      const segment = timeline.data.find((s) => s.id === segmentIds[0])
      segmentIds.slice(1).forEach((segmentId) => {
        const index = timeline.data.findIndex((s) => s.id === segmentId)
        segment.start = Math.min(segment.start, timeline.data[index].start)
        segment.end = Math.max(segment.end, timeline.data[index].end)
        timeline.data.splice(index, 1)
      })
      if (annotation !== null) {
        segment.annotation = annotation
      }
      useTempStore().validateSelectedSegments()
    },
    onScreenshotGeneration(data) {
      data.id = crypto.randomUUID()
      data.manual = true
      const timeline = this.timelines.find((t) => t.type === 'screenshots')
      if (timeline) {
        // The image file is named after the frame, so a repeat is already covered by the entry
        const existing = timeline.data.find((s) => s.frame === data.frame)
        if (existing) {
          existing.manual = true
          return
        }
        timeline.data.push(data)
        timeline.data.sort((a, b) => a.frame - b.frame)
      } else {
        this.timelines.push({
          data: [data],
          id: crypto.randomUUID(),
          name: 'Screenshots',
          type: 'screenshots'
        })
      }
    },
    onScreenshotsGeneration(data) {
      data.forEach((screenshot) => {
        screenshot.id = crypto.randomUUID()
      })
      const timeline = this.timelines.find((t) => t.type === 'screenshots')
      if (timeline) {
        // Frames already in the track keep their entry, which may be marked as manual
        const frames = new Set(timeline.data.map((s) => s.frame))
        timeline.data = [...timeline.data, ...data.filter((s) => !frames.has(s.frame))].sort(
          (a, b) => a.frame - b.frame
        )
      } else {
        this.timelines.push({
          data,
          id: crypto.randomUUID(),
          name: 'Screenshots',
          type: 'screenshots'
        })
      }
    },
    onShotBoundaryDetection(data) {
      this.timelines.push({
        data: data.map((shot) => ({
          annotation: '',
          end: shot[1],
          id: crypto.randomUUID(),
          start: shot[0],
          vocabAnnotation: []
        })),
        id: crypto.randomUUID(),
        name: 'Shots Detected Automatically',
        type: 'shots',
        vocabulary: null
      })
    },
    redo() {
      this.$patch(useUndoStore().redo('undoable'))
    },
    renameTimeline(id, name) {
      this.getTimelineById(id).name = name
    },
    renameVocabulary(id, name) {
      for (const vocab of this.vocabularies) {
        if (vocab.id === id) {
          vocab.name = name
          break
        }
        for (const tag of vocab.tags) {
          if (tag.id === id) {
            tag.name = name
            break
          }
        }
      }
    },
    reorderTags(categoryId, id, index) {
      const category = this.vocabById.get(categoryId)
      const rawTags = toRaw(category.tags)
      const initialIndex = rawTags.findIndex((t) => t.id === id)

      const tags = [...rawTags]
      const [removed] = tags.splice(initialIndex, 1)
      tags.splice(index, 0, removed)

      category.tags = tags
    },
    reorderTimelines(id, index) {
      const initialIndex = this.timelines.findIndex((t) => t.id === id)

      const items = [...this.timelines]
      const [removed] = items.splice(initialIndex, 1)
      items.splice(index, 0, removed)

      this.timelines = items
    },
    runShotBoundaryDetection() {
      api.runShotBoundaryDetection(useMainStore().video, useMainStore().id)
    },
    splitSegment(timelineId, segmentId, position) {
      const timeline = this.getTimelineById(timelineId)
      const index = timeline.data.findIndex((s) => s.id === segmentId)
      const segment = timeline.data[index]
      const newSegmentId = crypto.randomUUID()
      timeline.data.splice(index + 1, 0, {
        annotation: '',
        end: segment.end,
        id: newSegmentId,
        start: position,
        vocabAnnotation: []
      })
      segment.end = position - 1
      return newSegmentId
    },
    undo() {
      this.$patch(useUndoStore().undo('undoable'))
    },
    unlinkTimelineFromVocabulary(timelineId) {
      const timeline = this.getTimelineById(timelineId)
      timeline.vocabulary = null
      timeline.data.forEach((s) => {
        s.vocabAnnotation = []
      })
    },
    vocabularyAdd(id, name) {
      const newId = crypto.randomUUID()

      if (id === null) {
        this.vocabularies.push({
          categories: [],
          id: newId,
          name
        })
      } else {
        // Categories and tags get a unique name, e.g. "New Tag 2"
        const parent = this.vocabById.get(id)
        const siblings = 'categories' in parent ? parent.categories : parent.tags
        const isTaken = (candidate) => siblings.some((s) => sameName(s.name, candidate))
        let uniqueName = name
        let n = 2
        while (isTaken(uniqueName)) {
          uniqueName = `${name} ${n}`
          n += 1
        }
        if ('categories' in parent) {
          parent.categories.push({ id: newId, name: uniqueName, tags: [] })
        } else {
          parent.tags.push({ id: newId, name: uniqueName })
        }
      }
      return newId
    },
    vocabularyDelete(id) {
      this.vocabularies = this.vocabularies.filter((v) => v.id !== id)
      this.vocabularies.forEach((v) => {
        v.categories = v.categories.filter((c) => c.id !== id)
        v.categories.forEach((c) => {
          c.tags = c.tags.filter((t) => t.id !== id)
        })
      })

      // Delete id from associated timelines / shots
      this.timelines.forEach((t) => {
        if (typeof t.vocabulary === 'string') {
          if (t.vocabulary === id) {
            t.vocabulary = null
          }
          t.data.forEach((s) => {
            s.vocabAnnotation = s.vocabAnnotation.filter((tag) => tag.id !== id)
          })
        }
      })
    },
    vocabularyRename(id, name) {
      if (this.vocabById.has(id)) {
        this.vocabById.get(id).name = name
      }
    }
  }
})
