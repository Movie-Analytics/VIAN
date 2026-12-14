<template>
  <SplitterContainer
    v-if="videoColumn"
    class="toplevel-splitter"
    :inital-panel1-percent="35"
    storage-key="layout-tibava-vertical-top-level"
  >
    <template #panel1>
      <v-card class="h-100 w-100" data-tour="video">
        <VideoPlayer></VideoPlayer>
      </v-card>
    </template>

    <template #panel2>
      <SplitterContainer layout="vertical" storage-key="layout-tibava-vertical-side">
        <template #panel1>
          <VideoInspector data-tour="inspector"></VideoInspector>
        </template>

        <template #panel2>
          <div class="d-flex flex-1-1 flex-column height-min-0">
            <v-card class="d-flex flex-1-1 flex-column height-min-0" data-tour="timelines">
              <v-card-text class="d-flex flex-1-1 flex-column height-min-0">
                <Timelines></Timelines>
              </v-card-text>
            </v-card>
          </div>
        </template>
      </SplitterContainer>
    </template>
  </SplitterContainer>

  <SplitterContainer
    v-else
    class="toplevel-splitter"
    layout="vertical"
    storage-key="layout-tibava-top-level"
  >
    <template #panel1>
      <SplitterContainer :horizontal-breakpoint="700" storage-key="layout-tibava-video-info">
        <template #panel1>
          <v-card class="h-100 w-100" data-tour="video">
            <VideoPlayer></VideoPlayer>
          </v-card>
        </template>

        <template #panel2>
          <VideoInspector data-tour="inspector"></VideoInspector>
        </template>
      </SplitterContainer>
    </template>

    <template #panel2>
      <div class="d-flex flex-1-1 flex-column height-min-0">
        <v-card class="d-flex flex-1-1 flex-column height-min-0" data-tour="timelines">
          <v-card-text class="d-flex flex-1-1 flex-column height-min-0">
            <Timelines></Timelines>
          </v-card-text>
        </v-card>
      </div>
    </template>
  </SplitterContainer>
</template>

<script>
import SplitterContainer from '@renderer/components/SplitterContainer.vue'
import Timelines from '@renderer/components/Timelines.vue'
import VideoInspector from '@renderer/components/VideoInspector.vue'
import VideoPlayer from '@renderer/components/VideoPlayer.vue'

export default {
  name: 'LayoutTibava',
  components: { SplitterContainer, Timelines, VideoInspector, VideoPlayer },

  props: {
    // Show the video in a full-height column, with inspector and timeline beside it.
    videoColumn: Boolean
  }
}
</script>

<style scoped>
.toplevel-splitter {
  height: calc(100vh - 80px);
}
</style>
