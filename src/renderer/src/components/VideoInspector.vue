<template>
  <v-card class="d-flex flex-column h-100 w-100">
    <v-tabs v-model="tab" show-arrows class="flex-0-0">
      <v-tab :disabled="undoableStore.shotTimelines.length == 0" value="shots">
        {{ $t('pages.video.tabs.segmentation') }}
      </v-tab>

      <v-tab value="selection">{{ $t('pages.video.tabs.annotation') }}</v-tab>

      <v-tab value="info">{{ $t('pages.video.tabs.info') }}</v-tab>

      <v-tab value="notes">{{ $t('pages.video.tabs.notes') }}</v-tab>
    </v-tabs>

    <v-card-text class="d-flex flex-1-1 flex-column height-min-0">
      <v-tabs-window id="info-tabs" v-model="tab" class="d-flex flex-1-1 flex-column height-min-0">
        <v-tabs-window-item value="shots" class="h-100">
          <ShotList></ShotList>
        </v-tabs-window-item>

        <v-tabs-window-item value="selection" class="h-100 overflow-y-auto">
          <ShotDetail></ShotDetail>
        </v-tabs-window-item>

        <v-tabs-window-item value="info">
          <p v-if="videoPath">{{ $t('pages.video.info.path') }}: {{ videoPath }}</p>

          <p v-if="mainStore.formatName">
            {{ $t('pages.video.info.format') }}: {{ mainStore.formatName }}
          </p>

          <p v-if="mainStore.codecName">
            {{ $t('pages.video.info.codec') }}: {{ mainStore.codecName }}
          </p>

          <p v-if="mainStore.pixelFormat">
            {{ $t('pages.video.info.pixelFormat') }}: {{ mainStore.pixelFormat }}
          </p>

          <p v-if="mainStore.fps">
            {{ $t('pages.video.info.fps') }}: {{ mainStore.fps.toFixed(2) }}
          </p>

          <p v-if="mainStore.height && mainStore.width">
            {{ $t('pages.video.info.resolution') }}: {{ mainStore.width }} x
            {{ mainStore.height }}
          </p>

          <p v-if="duration">{{ $t('pages.video.info.duration') }}: {{ duration }}</p>

          <p v-if="mainStore.numFrames">
            {{ $t('pages.video.info.totalFrames') }}: {{ mainStore.numFrames }}
          </p>

          <p v-if="mainStore.bitRate">
            {{ $t('pages.video.info.bitRate') }}: {{ bitRateReadable }}
          </p>
        </v-tabs-window-item>

        <v-tabs-window-item value="notes" class="h-100 overflow-y-auto">
          <v-textarea
            :model-value="notesBuffer"
            :label="$t('pages.video.notes.label')"
            :hint="$t('pages.video.notes.hint')"
            persistent-hint
            rows="8"
            auto-grow
            @update:model-value="updateNotes"
          ></v-textarea>
        </v-tabs-window-item>
      </v-tabs-window>
    </v-card-text>
  </v-card>
</template>

<script>
import { mapStores } from 'pinia'

import ShotDetail from '@renderer/components/ShotDetail.vue'
import ShotList from '@renderer/components/ShotList.vue'
import { useMainStore } from '@renderer/stores/main'
import { useUndoableStore } from '@renderer/stores/undoable'

export default {
  name: 'VideoInspector',
  components: { ShotDetail, ShotList },

  data: () => ({
    // Typing is collected here and written to the store once it pauses. Each store
    // change is saved separately, and on the web those saves can arrive out of order.
    notesBuffer: '',
    notesTimeout: null
  }),

  computed: {
    ...mapStores(useMainStore, useUndoableStore),

    bitRateReadable() {
      if (!this.mainStore.bitRate) return null
      return `${(this.mainStore.bitRate / 1000).toFixed(0)} kbps`
    },

    duration() {
      if (this.mainStore.numFrames === null) return null
      return this.mainStore.timeReadableFrame(this.mainStore.numFrames)
    },

    tab: {
      get() {
        return this.mainStore.inspectorTab
      },

      set(value) {
        this.mainStore.inspectorTab = value
      }
    },

    videoPath() {
      if (!this.mainStore.video) return null
      return this.mainStore.video.replace(/^app:\/\//u, '')
    }
  },

  watch: {
    'mainStore.notes': {
      handler(notes) {
        if (this.notesTimeout === null) this.notesBuffer = notes
      },

      immediate: true
    }
  },

  beforeUnmount() {
    // Keep what was typed just before leaving the project or switching the layout
    if (this.notesTimeout !== null) this.saveNotes()
  },

  methods: {
    saveNotes() {
      clearTimeout(this.notesTimeout)
      this.notesTimeout = null
      // A patch is saved right away. The project page clears the store as it closes,
      // so a plain assignment would be saved too late, without the project's id.
      this.mainStore.$patch({ notes: this.notesBuffer })
    },

    updateNotes(notes) {
      this.notesBuffer = notes
      clearTimeout(this.notesTimeout)
      this.notesTimeout = setTimeout(this.saveNotes, 500)
    }
  }
}
</script>

<!-- eslint-disable-next-line vue/enforce-style-attribute -->
<style>
#info-tabs > .v-window__container {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
}
</style>
