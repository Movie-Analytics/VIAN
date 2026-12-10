<template>
  <!--
    Vertical videos (height > width): video in a full-height column on the left,
    inspector and timeline stacked to its right.
  -->
  <SplitterContainer
    v-if="isVerticalVideo"
    class="toplevel-splitter"
    :inital-panel1-percent="35"
    storage-key="layout-tibava-vertical-top-level"
  >
    <template #panel1>
      <v-card class="h-100 w-100">
        <VideoPlayer></VideoPlayer>
      </v-card>
    </template>

    <template #panel2>
      <SplitterContainer layout="vertical" storage-key="layout-tibava-vertical-side">
        <template #panel1>
          <VideoInspector></VideoInspector>
        </template>

        <template #panel2>
          <div class="d-flex flex-1-1 flex-column height-min-0">
            <v-card class="d-flex flex-1-1 flex-column height-min-0">
              <v-card-text class="d-flex flex-1-1 flex-column height-min-0">
                <Timelines></Timelines>
              </v-card-text>
            </v-card>
          </div>
        </template>
      </SplitterContainer>
    </template>
  </SplitterContainer>

  <!-- Horizontal videos: video and inspector on top, timeline below. -->
  <SplitterContainer
    v-else
    class="toplevel-splitter"
    layout="vertical"
    storage-key="layout-tibava-top-level"
  >
    <template #panel1>
      <SplitterContainer :horizontal-breakpoint="700" storage-key="layout-tibava-video-info">
        <template #panel1>
          <v-card class="h-100 w-100">
            <VideoPlayer></VideoPlayer>
          </v-card>
        </template>

        <template #panel2>
          <VideoInspector></VideoInspector>
        </template>
      </SplitterContainer>
    </template>

    <template #panel2>
      <div class="d-flex flex-1-1 flex-column height-min-0">
        <v-card class="d-flex flex-1-1 flex-column height-min-0">
          <v-card-text class="d-flex flex-1-1 flex-column height-min-0">
            <Timelines></Timelines>
          </v-card-text>
        </v-card>
      </div>
    </template>
  </SplitterContainer>
</template>

<script>
import { mapStores } from 'pinia'

import SplitterContainer from '@renderer/components/SplitterContainer.vue'
import Timelines from '@renderer/components/Timelines.vue'
import VideoInspector from '@renderer/components/VideoInspector.vue'
import VideoPlayer from '@renderer/components/VideoPlayer.vue'
import { useMainStore } from '@renderer/stores/main'

export default {
  name: 'LayoutTibava',
  components: { SplitterContainer, Timelines, VideoInspector, VideoPlayer },

  computed: {
    ...mapStores(useMainStore),

    // Width and height are null until the video info is loaded; until then
    // the default (horizontal) arrangement is used.
    isVerticalVideo() {
      const { width, height } = this.mainStore
      return width !== null && height !== null && height > width
    }
  }
}
</script>

<style scoped>
.toplevel-splitter {
  height: calc(100vh - 80px);
}
</style>
