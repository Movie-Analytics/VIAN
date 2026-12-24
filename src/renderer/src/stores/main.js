import { defineStore } from 'pinia'

import api from '@renderer/api'
import { useUndoableStore } from './undoable'

export const useMainStore = defineStore('main', {
  state: () => ({
    bitRate: null,
    codecName: null,
    formatName: null,
    fps: null,
    height: null,
    id: null,
    inspectorTab: null,
    // Free text about the whole project, saved with it
    notes: '',
    numFrames: null,
    pixelFormat: null,
    playbackRate: 1,
    video: null,
    videoDuration: null,
    videoPosition: 0,
    volume: 100,
    width: null
  }),
  /* eslint-disable-next-line vue/sort-keys */
  actions: {
    initialize() {
      this.$subscribe((mutation, state) => {
        if (this.id === null) return
        const copyState = JSON.parse(JSON.stringify(state))
        api.saveStore('main', copyState)
      })
      // Set up listener
      api.onVideoInfo((data) => {
        this.bitRate = data.bitRate
        this.codecName = data.codecName
        this.fps = data.fps
        this.formatName = data.formatName
        this.height = data.height
        this.numFrames = data.numFrames
        this.pixelFormat = data.pixelFormat
        this.width = data.width
      })
    },
    async loadStore(projectId) {
      const state = await api.loadStore('main', projectId)
      if (state !== null) {
        this.$patch(state)
      }
    },
    async openVideo(id, video) {
      // TODO could become race condition, meta or backend should create file
      // and then just loadProject
      if (video !== null) {
        const success = await api.getVideoInfo(video, id)
        if (!success) return false
      }

      const undoableStore = useUndoableStore()
      this.id = id
      undoableStore.id = id
      this.video = video
      return true
    },
    timeReadableFrame(frame, framenum = false) {
      const totalSeconds = frame / this.fps
      return this.timeReadableSec(totalSeconds, framenum)
    },
    timeReadableSec(t, framenum = false) {
      const hours = Math.floor(t / 3600)
      const minutes = Math.floor((t % 3600) / 60)
      const seconds = Math.floor(t % 60)
      const frame =
        ':' +
        Math.floor((t % 1) * this.fps)
          .toString()
          .padStart(2, '0')
      const frameString = framenum ? frame : ''

      const formattedHours = String(hours).padStart(2, '0')
      const formattedMinutes = String(minutes).padStart(2, '0')
      const formattedSeconds = String(seconds).padStart(2, '0')

      return `${formattedHours}:${formattedMinutes}:${formattedSeconds}${frameString}`
    }
  }
})
