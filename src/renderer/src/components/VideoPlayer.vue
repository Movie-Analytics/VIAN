<template>
  <v-sheet class="align-center d-flex flex-column h-100 w-100">
    <div id="video-grid" class="h-100">
      <video
        ref="video"
        class="height-min-0 ma-auto pa-2"
        crossorigin="anonymous"
        @durationchange="durationChange"
        @timeupdate="videoTimeUpdate"
        @error="videoError"
      >
        <source v-if="mainStore.video !== null" :src="mainStore.video" type="video/mp4" />

        <track
          v-if="undoableStore.subtitles !== null && undoableStore.subtitlesVisible"
          kind="subtitles"
          :src="undoableStore.subtitles"
          default
        />
      </video>

      <v-dialog v-model="missingVideoDialog" persistent max-width="500">
        <v-card>
          <v-card-title>
            {{ $t('components.videoPlayer.videoFileNotFound') }}
          </v-card-title>

          <v-card-text>
            {{ $t('components.videoPlayer.videoCouldNotBeLoaded') }}
          </v-card-text>

          <v-card-actions>
            <v-btn color="warning" @click="ignoreMissingVideo">
              {{ $t('common.ignore') }}
            </v-btn>

            <v-btn color="primary" @click="chooseNewVideoLocation">
              {{ $t('components.videoPlayer.chooseNewVideoLocation') }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>

      <div class="d-flex flex-0-0 flex-column">
        <div class="d-flex justify-space-between min-wide-control px-2">
          <div class="align-center d-flex">
            <v-btn
              v-tooltip="{
                text: $t('components.videoPlayer.tooltips.jumpBackward'),
                location: 'top'
              }"
              density="comfortable"
              size="small"
              icon
              :aria-label="$t('components.videoPlayer.tooltips.jumpBackward')"
              @click="jumpBackward"
            >
              <v-icon>mdi-skip-backward</v-icon>
            </v-btn>

            <v-btn
              v-tooltip="{
                text: $t('components.videoPlayer.tooltips.previousFrame'),
                location: 'top'
              }"
              density="comfortable"
              size="small"
              icon
              :aria-label="$t('components.videoPlayer.tooltips.previousFrame')"
              @click="backwardClicked"
            >
              <v-icon>mdi-step-backward</v-icon>
            </v-btn>

            <v-btn
              v-tooltip="{
                text: playingState
                  ? $t('components.videoPlayer.tooltips.pausePlayback')
                  : $t('components.videoPlayer.tooltips.playVideo'),
                location: 'top'
              }"
              density="comfortable"
              size="small"
              icon
              :aria-label="
                playingState
                  ? $t('components.videoPlayer.tooltips.pausePlayback')
                  : $t('components.videoPlayer.tooltips.playVideo')
              "
              @click="playPauseClicked"
            >
              <v-icon v-if="playingState">mdi-pause</v-icon>

              <v-icon v-else>mdi-play</v-icon>
            </v-btn>

            <v-btn
              v-tooltip="{
                text: $t('components.videoPlayer.tooltips.nextFrame'),
                location: 'top'
              }"
              density="comfortable"
              size="small"
              icon
              :aria-label="$t('components.videoPlayer.tooltips.nextFrame')"
              @click="forwardClicked"
            >
              <v-icon>mdi-step-forward</v-icon>
            </v-btn>

            <v-btn
              v-tooltip="{
                text: $t('components.videoPlayer.tooltips.jumpForward'),
                location: 'top'
              }"
              density="comfortable"
              size="small"
              icon
              :aria-label="$t('components.videoPlayer.tooltips.jumpForward')"
              @click="jumpForward"
            >
              <v-icon>mdi-skip-forward</v-icon>
            </v-btn>

            <v-menu>
              <template #activator="{ props }">
                <v-chip
                  v-tooltip="{
                    text: $t('components.videoPlayer.playbackRateHelp'),
                    location: 'top'
                  }"
                  class="playback-rate"
                  variant="text"
                  v-bind="props"
                >
                  {{ playbackRate }}x
                </v-chip>
              </template>

              <v-list class="pb-0 pt-0" density="compact">
                <v-list-item
                  v-for="rate in playbackRates"
                  :key="rate"
                  :active="rate === playbackRate"
                  :title="rate + 'x'"
                  @click="setPlaybackRate(rate)"
                ></v-list-item>
              </v-list>
            </v-menu>

            <v-text-field
              v-if="editingTime"
              v-model="timeInput"
              :error="timeInputInvalid"
              autofocus
              density="compact"
              hide-details
              single-line
              variant="outlined"
              width="150"
              @blur="editingTime = false"
              @keydown.enter="jumpToTimeInput"
              @keydown.esc="editingTime = false"
            ></v-text-field>

            <p v-else class="cursor-pointer" @dblclick="startTimeEdit">{{ readableTime }}</p>
          </div>

          <div class="align-center d-flex">
            <v-btn
              v-if="pictureInPictureEnabled"
              v-tooltip="{
                text: $t('components.videoPlayer.tooltips.pictureInPicture'),
                location: 'top'
              }"
              density="comfortable"
              size="small"
              icon
              :aria-label="$t('components.videoPlayer.tooltips.pictureInPicture')"
              @click="pictureInPictureClicked"
            >
              <v-icon>mdi-picture-in-picture-top-right</v-icon>
            </v-btn>

            <v-btn
              v-tooltip="{
                text: $t('components.videoPlayer.tooltips.takeScreenshot'),
                location: 'top'
              }"
              density="comfortable"
              size="small"
              icon
              :aria-label="$t('components.videoPlayer.tooltips.takeScreenshot')"
              @click="screenshotClicked"
            >
              <v-icon>mdi-camera</v-icon>
            </v-btn>

            <div class="volume-control">
              <v-btn
                v-tooltip="{
                  text:
                    volume === 0
                      ? $t('components.videoPlayer.tooltips.unmute')
                      : $t('components.videoPlayer.tooltips.mute'),
                  location: 'bottom'
                }"
                density="comfortable"
                size="small"
                icon
                :aria-label="
                  volume === 0
                    ? $t('components.videoPlayer.tooltips.unmute')
                    : $t('components.videoPlayer.tooltips.mute')
                "
                @click.stop="toggleMute"
              >
                <v-icon>{{ volume === 0 ? 'mdi-volume-mute' : 'mdi-volume-high' }}</v-icon>
              </v-btn>

              <div class="volume-slider-popup">
                <v-slider
                  v-model="volume"
                  class="volume-slider"
                  direction="vertical"
                  :step="1"
                  :min="0"
                  :max="100"
                  thumb-size="12"
                  track-size="3"
                  hide-details
                  @update:model-value="updateVolume"
                >
                </v-slider>
              </div>
            </div>

            <v-btn
              v-if="undoableStore.subtitles !== null"
              v-tooltip="{
                text: undoableStore.subtitlesVisible
                  ? $t('components.videoPlayer.tooltips.hideSubtitles')
                  : $t('components.videoPlayer.tooltips.showSubtitles'),
                location: 'top'
              }"
              icon
              :aria-label="
                undoableStore.subtitlesVisible
                  ? $t('components.videoPlayer.tooltips.hideSubtitles')
                  : $t('components.videoPlayer.tooltips.showSubtitles')
              "
              @click="toggleSubtitles"
            >
              <v-icon v-if="undoableStore.subtitlesVisible">mdi-subtitles</v-icon>

              <v-icon v-else>mdi-subtitles-outline</v-icon>
            </v-btn>
          </div>
        </div>

        <v-slider
          v-model="sliderPosition"
          :max="mainStore.videoDuration"
          :step="0.1"
          hide-details="true"
          class="px-2"
          @update:model-value="sliderMoved"
        ></v-slider>
      </div>
    </div>
  </v-sheet>
</template>

<script>
import api from '@renderer/api'
import { mapStores } from 'pinia'
import shortcuts from '@renderer/shortcuts'
import { useMainStore } from '@renderer/stores/main'
import { useMetaStore } from '@renderer/stores/meta'
import { useTempStore } from '@renderer/stores/temp'
import { useUndoableStore } from '@renderer/stores/undoable'

export default {
  name: 'VideoPlayer',

  data() {
    return {
      editingTime: false,
      lastVolume: 100,
      missingVideoDialog: false,
      playbackRates: [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 4, 8, 16],
      playingState: false,
      sliderPosition: 0,
      timeInput: ''
    }
  },

  computed: {
    pictureInPictureEnabled() {
      return document.pictureInPictureEnabled
    },

    playbackRate: {
      get() {
        return this.mainStore.playbackRate
      },

      set(value) {
        this.mainStore.playbackRate = value
      }
    },

    readableTime() {
      return this.mainStore.timeReadableSec(this.tempStore.playPosition, true)
    },

    timeInputInvalid() {
      return this.parseTimeInput(this.timeInput) === null
    },

    volume: {
      get() {
        return this.mainStore.volume
      },

      set(value) {
        this.mainStore.volume = value
      }
    },

    ...mapStores(useMainStore, useMetaStore, useTempStore, useUndoableStore)
  },

  watch: {
    // Immediate, because the player is only created once the project is loaded
    'mainStore.video': {
      async handler() {
        await this.$nextTick()

        const video = this.$refs.video
        video?.load()

        if (!this.mainStore.video) return

        const videoExists = await this.checkVideoExists(this.mainStore.video)

        // The player is recreated when the layout changes, so remember a dismissal
        if (!videoExists && this.tempStore.ignoredMissingVideo !== this.mainStore.video) {
          this.missingVideoDialog = true
        }
      },

      immediate: true
    },

    'tempStore.playJumpPosition'(newValue) {
      if (newValue !== null) {
        this.$refs.video.currentTime = newValue
        this.tempStore.playPosition = newValue
        this.tempStore.playJumpPosition = null
      }
    }
  },

  mounted() {
    // Register event handlers for menu buttons
    api.onTogglePlayback(this.playPauseClicked)
    api.onFrameForward(this.forwardClicked)
    api.onFrameBackward(this.backwardClicked)
    api.onPlaybackForward(this.playForward)
    api.onStopPlayback(this.stopClicked)
    api.onSegmentPrevious(this.navigateToPreviousSegment)
    api.onSegmentNext(this.navigateToNextSegment)

    shortcuts.register(' ', this.playPauseClicked)
    shortcuts.register('ArrowRight', this.forwardClicked)
    shortcuts.register('ArrowLeft', this.backwardClicked)
    shortcuts.register('k', this.stopClicked)
    shortcuts.register('l', this.playForward)
    shortcuts.register('ArrowUp', this.navigateToPreviousSegment)
    shortcuts.register('ArrowDown', this.navigateToNextSegment)
    shortcuts.register('Tab', this.navigateToNextSegment)
    shortcuts.register('s', this.screenshotClicked)
  },

  beforeUnmount() {
    for (const key of [
      ' ',
      'ArrowRight',
      'ArrowLeft',
      'k',
      'l',
      'ArrowUp',
      'ArrowDown',
      'Tab',
      's'
    ]) {
      shortcuts.clear(key)
    }
  },

  methods: {
    backwardClicked() {
      this.$refs.video.currentTime -= 1 / this.mainStore.fps
    },

    async checkVideoExists(url) {
      try {
        const res = await fetch(url, { method: 'HEAD' })
        return res.ok
      } catch {
        return false
      }
    },

    async chooseNewVideoLocation() {
      const previousVideo = this.mainStore.video
      if (!(await this.metaStore.relinkVideo())) return

      this.missingVideoDialog = false
      // The watcher only reloads the video when its path changes
      if (this.mainStore.video === previousVideo) {
        this.$refs.video.load()
      }
    },

    durationChange(event) {
      this.mainStore.videoDuration = event.target.duration
      event.target.playbackRate = this.playbackRate
      event.target.volume = this.volume / 100

      if (event.target.currentTime === 0 && this.mainStore.videoPosition > 0) {
        event.target.currentTime = Math.min(this.mainStore.videoPosition, event.target.duration)
      }
    },

    forwardClicked() {
      this.$refs.video.currentTime += 1 / this.mainStore.fps
    },

    ignoreMissingVideo() {
      this.tempStore.ignoredMissingVideo = this.mainStore.video
      this.missingVideoDialog = false
    },

    jumpBackward() {
      this.$refs.video.currentTime = Math.max(0, this.$refs.video.currentTime - 5)
    },

    jumpForward() {
      this.$refs.video.currentTime = Math.min(
        this.$refs.video.duration,
        this.$refs.video.currentTime + 5
      )
    },

    jumpToTimeInput() {
      const seconds = this.parseTimeInput(this.timeInput)
      if (seconds === null) return
      this.$refs.video.currentTime = Math.min(seconds, this.mainStore.videoDuration)
      this.editingTime = false
    },

    navigateToNextSegment() {
      const currentTime = Math.ceil(this.$refs.video.currentTime * this.mainStore.fps)

      if (this.tempStore.selectedSegments.size > 0) {
        const [selectedSegId, selectedTimelId] = this.tempStore.selectedSegments
          .entries()
          .next().value
        const timeline = this.undoableStore.timelines.find((t) => t.id === selectedTimelId)
        const segmentIndex = timeline.data.findIndex((s) => s.id === selectedSegId)
        const nextSegment = timeline.data[segmentIndex + 1]
        if (!nextSegment) return
        this.$refs.video.currentTime = (nextSegment.start ?? nextSegment.frame) / this.mainStore.fps
        this.tempStore.selectedSegments = new Map([[nextSegment.id, timeline.id]])
      } else if (this.undoableStore.shotTimelines.length > 0) {
        const timeline = this.undoableStore.shotTimelines[0]
        const segment = timeline.data.filter((s) => s.start > currentTime)[0]
        if (!segment) return
        this.$refs.video.currentTime = segment.start / this.mainStore.fps
        this.tempStore.selectedSegments = new Map([[segment.id, timeline.id]])
      }
    },

    navigateToPreviousSegment() {
      const currentTime = Math.floor(this.$refs.video.currentTime * this.mainStore.fps)

      if (this.tempStore.selectedSegments.size > 0) {
        const [selectedSegId, selectedTimelId] = this.tempStore.selectedSegments
          .entries()
          .next().value
        const timeline = this.undoableStore.timelines.find((t) => t.id === selectedTimelId)
        const segIndex = timeline.data.findIndex((s) => s.id === selectedSegId)
        const nextSegment = timeline.data[segIndex - 1]
        if (!nextSegment) return
        this.$refs.video.currentTime = (nextSegment.start ?? nextSegment.frame) / this.mainStore.fps
        this.tempStore.selectedSegments = new Map([[nextSegment.id, timeline.id]])
      } else if (this.undoableStore.shotTimelines.length > 0) {
        const timeline = this.undoableStore.shotTimelines[0]
        const filtered = timeline.data.filter((s) => s.start < currentTime)
        const segment = filtered[filtered.length - 1]
        if (!segment) return
        this.$refs.video.currentTime = segment.start / this.mainStore.fps
        this.tempStore.selectedSegments = new Map([[segment.id, timeline.id]])
      }
    },

    parseTimeInput(text) {
      // HH:MM:SS:FF, or HH:MM:SS without frames
      const parts = text.trim().split(':')
      if ((parts.length !== 3 && parts.length !== 4) || !parts.every((x) => /^\d+$/u.test(x))) {
        return null
      }
      const [hours, minutes, seconds, frames = 0] = parts.map(Number)
      return hours * 3600 + minutes * 60 + seconds + frames / this.mainStore.fps
    },

    pictureInPictureClicked() {
      this.$refs.video.requestPictureInPicture()
    },

    playForward() {
      if (this.playingState) {
        const index = this.playbackRates.indexOf(this.playbackRate)
        this.playbackRate = this.playbackRates[(index + 1) % this.playbackRates.length]
      }
      this.$refs.video.playbackRate = this.playbackRate
      this.$refs.video.play()
      this.playingState = true
    },

    async playPauseClicked() {
      if (this.playingState) {
        this.stopPlayback()
      } else {
        try {
          await this.$refs.video.play()
          this.playingState = true
        } catch (error) {
          console.error('Video playback failed:', error)
          this.videoError()
        }
      }
    },

    screenshotClicked() {
      this.undoableStore.generateScreenshot(
        Math.floor(this.$refs.video.currentTime * this.mainStore.fps)
      )
    },

    setPlaybackRate(rate) {
      this.playbackRate = rate
      this.$refs.video.playbackRate = rate
    },

    sliderMoved(value) {
      this.$refs.video.currentTime = value
    },

    startTimeEdit() {
      this.timeInput = this.readableTime
      this.editingTime = true
    },

    stopClicked() {
      this.setPlaybackRate(1)
      this.stopPlayback()
    },

    stopPlayback() {
      this.$refs.video.pause()
      this.playingState = false
    },

    toggleMute() {
      if (this.volume === 0) {
        this.volume = this.lastVolume
      } else {
        this.lastVolume = this.volume
        this.volume = 0
      }
      this.updateVolume(this.volume)
    },

    toggleSubtitles() {
      this.undoableStore.subtitlesVisible = !this.undoableStore.subtitlesVisible
    },

    updateVolume(value) {
      if (this.$refs.video) {
        this.$refs.video.volume = value / 100
      }
    },

    videoError() {
      this.stopPlayback()
      this.missingVideoDialog = true
    },

    videoTimeUpdate(event) {
      this.tempStore.playPosition = event.target.currentTime
      this.sliderPosition = event.target.currentTime
      this.tempStore.selectSegmentAtFrame(Math.round(event.target.currentTime * this.mainStore.fps))

      // Skip the reset to 0 that happens while a video is (re)loading, and avoid
      // writing the project store on every tick
      if (
        event.target.readyState > 0 &&
        Math.floor(event.target.currentTime) !== Math.floor(this.mainStore.videoPosition)
      ) {
        this.mainStore.videoPosition = event.target.currentTime
      }
    }
  }
}
</script>

<style scoped>
video {
  max-width: 100%;
  max-height: 100%;
}
.min-wide-control {
  min-width: 300px;
}
.playback-rate {
  font-family: monospace;
  font-size: 0.9em;
  min-width: 40px !important;
  opacity: 0.7;
  pointer-events: auto !important;
}
.volume-control {
  position: relative;
  display: flex;
  align-items: center;
}
.volume-slider-popup {
  display: none;
  position: absolute;
  bottom: 100%;
  left: 0;
  width: 100%;
  z-index: 100;
  justify-content: center;
  padding: 8px 0 4px;
  background-color: rgb(var(--v-theme-surface));
  border-radius: 16px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
}
.volume-control:hover .volume-slider-popup {
  display: flex;
}
.volume-slider :deep(> .v-input__control) {
  /* min height sets the height of the slider here */

  min-height: 80px;
}
#video-grid {
  display: grid;
  align-content: center;
}
</style>
