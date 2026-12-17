<template>
  <v-app-bar density="compact">
    <v-app-bar-title>
      {{ $t('app.title') }}
      <!--
        Relinking re-reads the video, which the web version can't check yet.
        Running jobs would deliver results from the old video.
      -->
      <v-btn
        v-if="mainStore.video && electron"
        v-tooltip="$t('pages.video.tooltips.changeVideo')"
        :disabled="runningJobs"
        class="text-medium-emphasis text-none"
        size="small"
        variant="text"
        append-icon="mdi-swap-horizontal"
        @click="metaStore.relinkVideo()"
      >
        {{ videoFileName }}
      </v-btn>

      <span v-else-if="mainStore.video" class="text-body-2 text-medium-emphasis">
        {{ videoFileName }}
      </span>
    </v-app-bar-title>

    <v-btn v-tooltip="$t('pages.video.tooltips.undo')" :disabled="!isUndoable" icon @click="undo">
      <v-icon>mdi-undo</v-icon>
    </v-btn>

    <v-btn v-tooltip="$t('pages.video.tooltips.redo')" :disabled="!isRedoable" icon @click="redo">
      <v-icon>mdi-redo</v-icon>
    </v-btn>

    <v-menu v-model="jobMenuVisible" :close-on-content-click="false">
      <template #activator="{ props }">
        <v-btn
          v-tooltip="$t('pages.video.tooltips.jobList')"
          :disabled="!hasJobs"
          icon
          v-bind="props"
        >
          <v-badge v-if="runningJobs" color="error" dot>
            <v-icon>mdi-history</v-icon>
          </v-badge>

          <v-icon v-else>mdi-history</v-icon>
        </v-btn>
      </template>

      <v-list>
        <v-list-item v-for="(job, i) in projectJobs" :key="i">
          <v-list-item-title>{{ job.type }}</v-list-item-title>

          <template #append>
            <v-btn
              v-if="electron && job.status === 'ERROR'"
              v-tooltip="$t('common.reportBug')"
              icon="mdi-bug-outline"
              size="small"
              variant="text"
              class="me-2"
              @click="reportBug(job.id)"
            ></v-btn>

            <v-badge :color="statusToColor(job.status)" :content="job.status" inline></v-badge>
          </template>

          <template #prepend>
            <v-btn
              v-if="job.status === 'RUNNING'"
              icon
              variant="text"
              class="me-2"
              @click="tempStore.terminateJob(job.id)"
            >
              <v-icon>mdi-close</v-icon>
            </v-btn>
          </template>
        </v-list-item>
      </v-list>
    </v-menu>

    <v-btn v-tooltip="$t('pages.video.tooltips.home')" icon @click="homeClicked">
      <v-icon>mdi-home</v-icon>
    </v-btn>
  </v-app-bar>

  <v-navigation-drawer
    v-model:rail="drawerRail"
    permanent
    location="right"
    width="325"
    expand-on-hover
  >
    <v-list v-model:opened="drawerGroupsOpen" density="compact" nav>
      <div data-tour="tools">
        <v-list-item
          v-tooltip="{
            text: $t('pages.video.drawer.tooltips.shotBoundaryDetection'),
            location: 'left'
          }"
          prepend-icon="mdi-movie-open"
          :title="$t('pages.video.drawer.shotBoundaryDetection')"
          @click="shotBoundaryDialog = true"
        ></v-list-item>

        <v-list-item
          v-tooltip="{ text: $t('pages.video.drawer.tooltips.loadSubtitles'), location: 'left' }"
          :title="$t('pages.video.drawer.loadSubtitles')"
          prepend-icon="mdi-microphone-message"
          @click="loadSubtitles"
        ></v-list-item>

        <v-list-item
          v-tooltip="{
            text: $t('pages.video.drawer.tooltips.generateScreenshots'),
            location: 'left'
          }"
          prepend-icon="mdi-image-plus"
          :title="$t('pages.video.drawer.generateScreenshots')"
          @click="genScreenshotDialog = true"
        ></v-list-item>
      </div>

      <v-divider class="my-5"></v-divider>

      <div data-tour="data">
        <v-list-item
          v-tooltip="{ text: $t('pages.video.drawer.tooltips.manageVocabulary'), location: 'left' }"
          prepend-icon="mdi-playlist-edit"
          :title="$t('pages.video.drawer.manageVocabulary')"
          @click="manageVocabulary"
        ></v-list-item>

        <v-list-group>
          <template #activator="{ props }">
            <v-list-item
              v-tooltip="{ text: $t('pages.video.drawer.tooltips.importData'), location: 'left' }"
              v-bind="props"
              prepend-icon="mdi-import"
              :title="$t('pages.video.drawer.importData')"
            />
          </template>

          <v-list-item
            prepend-icon="mdi-alpha-e-box"
            :title="$t('pages.video.drawer.importElan')"
            @click="importAnnotations()"
          />

          <v-list-item
            prepend-icon="mdi-alpha-t-box"
            :title="$t('pages.video.drawer.importTibavaWip')"
            @click="importTibava"
          />

          <v-list-item
            v-if="electron"
            prepend-icon="mdi-package-variant-closed"
            :title="$t('pages.video.drawer.importMediapkg')"
            @click="importMediaPkgDialog = true"
          />
        </v-list-group>

        <v-list-item
          v-tooltip="{ text: $t('pages.video.drawer.tooltips.exportData'), location: 'left' }"
          prepend-icon="mdi-export"
          :title="$t('pages.video.drawer.exportData')"
          @click="openExportDialog"
        ></v-list-item>
      </div>

      <v-divider class="my-5"></v-divider>

      <div data-tour="interface">
        <v-list-item
          v-if="darkMode"
          v-tooltip="{
            text: $t('pages.video.drawer.tooltips.switchToLightMode'),
            location: 'left'
          }"
          prepend-icon="mdi-weather-sunny"
          :title="$t('pages.video.drawer.switchToLightMode')"
          @click="switchLightMode"
        ></v-list-item>

        <v-list-item
          v-else
          v-tooltip="{ text: $t('pages.video.drawer.tooltips.switchToDarkMode'), location: 'left' }"
          prepend-icon="mdi-weather-night"
          :title="$t('pages.video.drawer.switchToDarkMode')"
          @click="switchLightMode"
        ></v-list-item>

        <v-list-item
          v-if="isGerman"
          v-tooltip="{ text: $t('pages.video.drawer.tooltips.switchToEnglish'), location: 'left' }"
          prepend-icon="mdi-translate"
          :title="$t('pages.video.drawer.switchToEnglish')"
          @click="switchLanguage"
        ></v-list-item>

        <v-list-group>
          <template #activator="{ props }">
            <v-list-item
              v-tooltip="{ text: $t('pages.video.drawer.tooltips.layout'), location: 'left' }"
              v-bind="props"
              prepend-icon="mdi-arrow-expand-all"
              :title="$t('pages.video.drawer.layout')"
            ></v-list-item>
          </template>

          <v-list-item
            prepend-icon="mdi-alpha-e-box"
            :title="$t('pages.video.drawer.tabbedLayout')"
            @click="layout = 'tibava'"
          >
          </v-list-item>

          <v-list-item
            prepend-icon="mdi-page-layout-sidebar-left"
            :title="$t('pages.video.drawer.tabbedLayoutVideoColumn')"
            @click="layout = 'tibava-video-column'"
          >
          </v-list-item>

          <v-list-item
            prepend-icon="mdi-move-resize"
            :title="$t('pages.video.drawer.draggableLayout')"
            @click="layout = 'draggable'"
          >
          </v-list-item>
        </v-list-group>

        <v-list-item
          v-tooltip="{ text: $t('pages.video.drawer.tooltips.shortcuts'), location: 'left' }"
          prepend-icon="mdi-keyboard"
          :title="$t('pages.video.drawer.shortcuts')"
          @click="shortcutsDialog = true"
        ></v-list-item>

        <v-list-item
          v-tooltip="{ text: $t('pages.video.drawer.tooltips.showTour'), location: 'left' }"
          prepend-icon="mdi-map-marker-path"
          :title="$t('pages.video.drawer.showTour')"
          @click="showTour"
        ></v-list-item>
      </div>
    </v-list>
  </v-navigation-drawer>

  <v-main id="main-content" class="ma-3">
    <template v-if="mainStoreLoaded">
      <LayoutTibava
        v-if="layout === 'tibava' || layout === 'tibava-video-column'"
        :video-column="layout === 'tibava-video-column'"
      ></LayoutTibava>

      <LayoutDraggable v-else-if="layout === 'draggable'"></LayoutDraggable>
    </template>

    <div v-else-if="!projectLoadFailed" class="align-center d-flex fill-height justify-center">
      <v-progress-circular indeterminate></v-progress-circular>
    </div>

    <v-dialog :model-value="projectLoadFailed" persistent max-width="400">
      <v-card>
        <v-card-title>{{ $t('pages.video.dialogs.projectLoadFailed.title') }}</v-card-title>

        <v-card-text>
          {{ $t('pages.video.dialogs.projectLoadFailed.description') }}
        </v-card-text>

        <v-card-actions>
          <v-btn color="primary" @click="leaveProject">
            {{ $t('pages.video.dialogs.projectLoadFailed.backToProjects') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="leaveProjectDialog" persistent max-width="400">
      <v-card>
        <v-card-title>{{ $t('pages.video.dialogs.leaveProject.title') }}</v-card-title>

        <v-card-text>
          {{ $t('pages.video.dialogs.leaveProject.description') }}
        </v-card-text>

        <v-card-actions>
          <v-btn color="warning" @click="leaveProjectDialog = false">
            {{ $t('common.cancel') }}
          </v-btn>

          <v-btn color="primary" @click="leaveProject">
            {{ $t('pages.video.dialogs.leaveProject.confirm') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="shotBoundaryDialog" persistent max-width="400">
      <v-card>
        <v-card-title>{{ $t('pages.video.dialogs.shotBoundaryDetection.title') }}</v-card-title>

        <v-card-text>
          {{ $t('pages.video.dialogs.shotBoundaryDetection.description') }}
        </v-card-text>

        <v-card-actions>
          <v-btn color="warning" @click="shotBoundaryDialog = false">
            {{ $t('common.cancel') }}
          </v-btn>

          <v-btn color="primary" @click="shotBoundaryDetectionClicked">
            {{ $t('pages.video.dialogs.shotBoundaryDetection.start') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="genScreenshotDialog" persistent max-width="400">
      <v-card>
        <v-card-title>{{ $t('pages.video.dialogs.generateScreenshots.title') }}</v-card-title>

        <v-card-text>
          {{ $t('pages.video.dialogs.generateScreenshots.description') }}
          <v-text-field
            v-model="screenshotInterval"
            :label="$t('pages.video.dialogs.generateScreenshots.intervalLabel')"
            type="number"
            min="1"
            max="100"
          ></v-text-field>

          <v-checkbox
            v-model="screenshotPerShot"
            :label="$t('pages.video.dialogs.generateScreenshots.perShotLabel')"
          ></v-checkbox>

          <v-select
            v-if="screenshotPerShot"
            v-model="screenshotShotTimeline"
            :items="undoableStore.shotTimelines"
            :label="$t('pages.video.dialogs.generateScreenshots.shotTimelineLabel')"
            item-title="name"
            item-value="id"
          >
          </v-select>
        </v-card-text>

        <v-card-actions>
          <v-btn color="warning" @click="genScreenshotDialog = false">
            {{ $t('common.cancel') }}
          </v-btn>

          <v-btn
            color="primary"
            :disabled="genScreenshotButtonDisabled"
            @click="generateScreenshots"
          >
            {{ $t('common.generate') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="exportDialog" persistent max-width="900" scrollable>
      <v-card>
        <v-card-title>{{ $t('pages.video.dialogs.export.title') }}</v-card-title>

        <v-tabs v-model="exportTab" grow>
          <v-tab value="tracks">{{ $t('pages.video.dialogs.export.tabs.tracks') }}</v-tab>

          <v-tab value="screenshots">{{ $t('pages.video.dialogs.export.tabs.screenshots') }}</v-tab>

          <v-tab value="project">{{ $t('pages.video.dialogs.export.tabs.project') }}</v-tab>
        </v-tabs>

        <v-divider></v-divider>

        <v-card-text class="pt-5">
          <v-window v-model="exportTab">
            <v-window-item value="tracks">
              <v-row>
                <v-col cols="5">
                  <p class="mb-2 text-body-2 text-medium-emphasis">
                    {{ $t('pages.video.dialogs.export.tracks.description') }}
                  </p>

                  <v-checkbox
                    :model-value="allTimelinesSelected"
                    :indeterminate="someTimelinesSelected"
                    :label="$t('pages.video.dialogs.export.tracks.selectAll')"
                    density="compact"
                    hide-details
                    class="font-weight-bold"
                    @click="toggleSelectAllTimelines"
                  ></v-checkbox>

                  <v-divider class="my-2"></v-divider>

                  <div v-for="group in exportTimelineGroups" :key="group.key" class="mb-2">
                    <div class="align-center d-flex">
                      <v-btn
                        :icon="
                          exportGroupsExpanded[group.key] ? 'mdi-chevron-down' : 'mdi-chevron-right'
                        "
                        variant="text"
                        density="compact"
                        size="small"
                        @click="toggleExportGroup(group.key)"
                      ></v-btn>

                      <span class="font-weight-medium">
                        {{ $t('pages.video.dialogs.export.tracks.groups.' + group.key) }}
                      </span>

                      <v-spacer></v-spacer>

                      <v-checkbox
                        :model-value="isGroupSelected(group)"
                        :indeterminate="isGroupPartiallySelected(group)"
                        density="compact"
                        hide-details
                        class="flex-0-0"
                        @click="toggleSelectGroup(group)"
                      ></v-checkbox>
                    </div>

                    <div v-show="exportGroupsExpanded[group.key]">
                      <v-checkbox
                        v-for="timeline in group.timelines"
                        :key="timeline.id"
                        v-model="exportSelectedTimelineIds"
                        :label="`${timeline.name} (${$t(
                          'pages.video.dialogs.export.tracks.trackTypes.' + timeline.type
                        )})`"
                        :value="timeline.id"
                        density="compact"
                        hide-details
                      ></v-checkbox>
                    </div>
                  </div>
                </v-col>

                <v-col cols="auto" class="px-0">
                  <v-divider vertical></v-divider>
                </v-col>

                <v-col>
                  <div class="d-flex flex-column ga-4">
                    <div>
                      <p class="font-weight-bold mb-1">
                        {{ $t('pages.video.dialogs.export.tracks.formats.elan.title') }}
                      </p>

                      <p class="mb-2 text-body-2 text-medium-emphasis">
                        {{ $t('pages.video.dialogs.export.tracks.formats.elan.description') }}
                      </p>

                      <span v-tooltip="elanDisabledReason || false">
                        <v-btn color="primary" :disabled="!!elanDisabledReason" @click="exportElan">
                          {{ $t('common.export') }}
                        </v-btn>
                      </span>
                    </div>

                    <div>
                      <p class="font-weight-bold mb-1">
                        {{ $t('pages.video.dialogs.export.tracks.formats.csv.title') }}
                      </p>

                      <p class="mb-2 text-body-2 text-medium-emphasis">
                        {{ $t('pages.video.dialogs.export.tracks.formats.csv.description') }}
                      </p>

                      <span v-tooltip="csvDisabledReason || false">
                        <v-btn
                          color="primary"
                          :disabled="!!csvDisabledReason"
                          @click="exportAnnotationsCsv(false)"
                        >
                          {{ $t('common.export') }}
                        </v-btn>
                      </span>
                    </div>

                    <div>
                      <p class="font-weight-bold mb-1">
                        {{ $t('pages.video.dialogs.export.tracks.formats.csvScreenshots.title') }}
                      </p>

                      <p class="mb-2 text-body-2 text-medium-emphasis">
                        {{
                          $t('pages.video.dialogs.export.tracks.formats.csvScreenshots.description')
                        }}
                      </p>

                      <span v-tooltip="csvDisabledReason || false">
                        <v-btn
                          color="primary"
                          :disabled="!!csvDisabledReason"
                          @click="exportAnnotationsCsv(true)"
                        >
                          {{ $t('common.export') }}
                        </v-btn>
                      </span>
                    </div>

                    <div>
                      <p class="font-weight-bold mb-1">
                        {{ $t('pages.video.dialogs.export.tracks.formats.mediapkg.title') }}
                      </p>

                      <p class="mb-2 text-body-2 text-medium-emphasis">
                        {{ $t('pages.video.dialogs.export.tracks.formats.mediapkg.description') }}
                        <a
                          href="https://github.com/sdsc-ordes/mava-exchange"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {{
                            $t('pages.video.dialogs.export.tracks.formats.mediapkg.docsLinkLabel')
                          }}</a
                        >.
                      </p>

                      <span v-tooltip="noSelectionDisabledReason || false">
                        <v-btn
                          color="primary"
                          :disabled="!!noSelectionDisabledReason"
                          @click="exportMediaPkg"
                        >
                          {{ $t('common.export') }}
                        </v-btn>
                      </span>
                    </div>
                  </div>
                </v-col>
              </v-row>
            </v-window-item>

            <v-window-item value="screenshots">
              <p class="mb-2 text-body-2 text-medium-emphasis">
                {{ $t('pages.video.dialogs.export.screenshots.description') }}
              </p>

              <p v-if="screenshotTimelines.length === 0">
                {{ $t('pages.video.dialogs.export.screenshots.none') }}
              </p>

              <v-checkbox
                v-for="timeline in screenshotTimelines"
                :key="timeline.id"
                v-model="screenshotExportTimelineIds"
                :label="timeline.name"
                :value="timeline.id"
                density="compact"
                hide-details
              ></v-checkbox>

              <v-card-actions class="px-0">
                <v-spacer></v-spacer>

                <span v-tooltip="screenshotExportDisabledReason || false">
                  <v-btn
                    color="primary"
                    :disabled="!!screenshotExportDisabledReason"
                    @click="exportScreenshotsOnly"
                  >
                    {{ $t('common.export') }}
                  </v-btn>
                </span>
              </v-card-actions>
            </v-window-item>

            <v-window-item value="project">
              <p>{{ $t('pages.video.dialogs.export.project.description') }}</p>

              <v-card-actions class="px-0">
                <v-spacer></v-spacer>

                <v-btn color="primary" @click="exportProject">
                  {{ $t('common.export') }}
                </v-btn>
              </v-card-actions>
            </v-window-item>
          </v-window>
        </v-card-text>

        <v-divider></v-divider>

        <v-card-actions>
          <v-spacer></v-spacer>

          <v-btn @click="exportDialog = false">
            {{ $t('common.close') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="importMediaPkgDialog" persistent max-width="500" scrollable>
      <v-card>
        <v-card-title>{{ $t('pages.video.dialogs.importMediapkg.title') }}</v-card-title>

        <v-card-text>
          {{ $t('pages.video.dialogs.importMediapkg.description') }}

          <v-file-input
            v-model="importMediaPkgFile"
            :label="$t('pages.video.dialogs.importMediapkg.fileLabel')"
            accept=".mediapkg"
            @update:model-value="loadImportMediaPkgTracks"
          ></v-file-input>

          <v-checkbox
            v-for="track in importMediaPkgTracks"
            :key="track.trackName"
            v-model="importMediaPkgSelectedTracks"
            :label="track.name"
            :value="track.trackName"
            density="compact"
            hide-details
          ></v-checkbox>
        </v-card-text>

        <v-card-actions>
          <v-btn color="warning" @click="importMediaPkgDialog = false">
            {{ $t('common.cancel') }}
          </v-btn>

          <v-btn
            color="primary"
            :disabled="importMediaPkgSelectedTracks.length === 0"
            @click="importMediaPkgIntoProjectClicked"
          >
            {{ $t('common.import') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="shortcutsDialog" max-width="600" scrollable>
      <v-card>
        <v-card-title>{{ $t('pages.video.dialogs.shortcuts.title') }}</v-card-title>

        <v-card-text>
          <ShortcutsList></ShortcutsList>
        </v-card-text>

        <v-card-actions>
          <v-btn color="warning" @click="shortcutsDialog = false">{{ $t('common.close') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <VocabularyDialog ref="vocabularyDialog"></VocabularyDialog>
  </v-main>
</template>

<script>
import { mapStores } from 'pinia'

import { hasSeenTour, startTour } from '@renderer/tour'
import LayoutDraggable from '@renderer/components/LayoutDraggable.vue'
import LayoutTibava from '@renderer/components/LayoutTibava.vue'
import ShortcutsList from '@renderer/components/ShortcutsList.vue'
import VocabularyDialog from '@renderer/components/VocabularyDialog.vue'
import api from '@renderer/api'
import { exportElanAnnotations } from '@renderer/importexport'
import shortcuts from '@renderer/shortcuts'
import { useMainStore } from '@renderer/stores/main'
import { useMetaStore } from '@renderer/stores/meta'
import { useTempStore } from '@renderer/stores/temp'
import { useUndoStore } from '@renderer/stores/undo'
import { useUndoableStore } from '@renderer/stores/undoable'

export default {
  name: 'Id',
  components: { LayoutDraggable, LayoutTibava, ShortcutsList, VocabularyDialog },

  data: () => ({
    drawerGroupsOpen: [],
    drawerRail: true,
    exportDialog: false,
    exportGroupsExpanded: {},
    exportSelectedTimelineIds: [],
    exportTab: 'tracks',
    genScreenshotDialog: false,
    importMediaPkgDialog: false,
    importMediaPkgFile: null,
    importMediaPkgSelectedTracks: [],
    importMediaPkgTracks: [],
    jobMenuHideTimeout: null,
    jobMenuVisible: false,
    lastImportedMediaPkgTracksJobId: null,
    layout: 'tibava',
    leaveProjectDialog: false,
    mainStoreLoaded: false,
    projectLoadFailed: false,
    screenshotExportTimelineIds: [],
    screenshotInterval: 10,
    screenshotPerShot: false,
    screenshotShotTimeline: null,
    shortcutsDialog: false,
    shotBoundaryDialog: false
  }),

  computed: {
    ...mapStores(useMainStore, useMetaStore, useTempStore, useUndoableStore, useUndoStore),

    allTimelinesSelected() {
      return (
        this.exportableTimelines.length > 0 &&
        this.exportSelectedTimelineIds.length === this.exportableTimelines.length
      )
    },

    csvDisabledReason() {
      if (this.noSelectionDisabledReason) return this.noSelectionDisabledReason
      const selectedTypes = new Set(
        this.exportableTimelines
          .filter((t) => this.exportSelectedTimelineIds.includes(t.id))
          .map((t) => t.type)
      )
      if (!selectedTypes.has('shots') || selectedTypes.has('scalar')) {
        return this.$t('pages.video.dialogs.export.tracks.disabledReasons.csvUnsupported')
      }
      return null
    },

    darkMode() {
      return this.$vuetify.theme.global.name === 'dark'
    },

    elanDisabledReason() {
      if (this.noSelectionDisabledReason) return this.noSelectionDisabledReason
      const selectedTypes = new Set(
        this.exportableTimelines
          .filter((t) => this.exportSelectedTimelineIds.includes(t.id))
          .map((t) => t.type)
      )
      if (selectedTypes.size !== 1 || !selectedTypes.has('shots')) {
        return this.$t('pages.video.dialogs.export.tracks.disabledReasons.shotsOnly')
      }
      return null
    },

    electron() {
      return IS_ELECTRON
    },

    exportTimelineGroups() {
      const isScreenshots = (t) => t.type.startsWith('screenshots')
      const isVocabulary = (t) => t.type === 'shots' && typeof t.vocabulary === 'string'
      const groups = [
        { key: 'screenshots', timelines: this.exportableTimelines.filter(isScreenshots) },
        {
          key: 'freeText',
          timelines: this.exportableTimelines.filter((t) => t.type === 'shots' && !isVocabulary(t))
        },
        { key: 'vocabulary', timelines: this.exportableTimelines.filter(isVocabulary) },
        { key: 'scalar', timelines: this.exportableTimelines.filter((t) => t.type === 'scalar') }
      ]
      return groups.filter((g) => g.timelines.length > 0)
    },

    exportableTimelines() {
      return this.undoableStore.timelines.filter(
        (t) => t.type === 'shots' || t.type === 'scalar' || t.type.startsWith('screenshots')
      )
    },

    genScreenshotButtonDisabled() {
      return this.screenshotPerShot && this.screenshotShotTimeline === null
    },

    hasJobs() {
      return this.projectJobs.length > 0
    },

    isGerman() {
      return this.$i18n.locale === 'de'
    },

    isRedoable() {
      return this.undoStore.isRedoable('undoable')
    },

    isUndoable() {
      return this.undoStore.isUndoable('undoable')
    },

    isVerticalVideo() {
      const { width, height } = this.mainStore
      return width !== null && height !== null && height > width
    },

    noSelectionDisabledReason() {
      return this.exportSelectedTimelineIds.length === 0
        ? this.$t('pages.video.dialogs.export.tracks.disabledReasons.noSelection')
        : null
    },

    // The web backend already scopes jobs to the open project server-side;
    // only the Electron job list needs filtering here.
    projectJobs() {
      if (!IS_ELECTRON) return this.tempStore.jobs
      return this.tempStore.jobs.filter((j) => j.projectId === this.mainStore.id)
    },

    runningJobs() {
      return this.projectJobs.some((j) => j.status === 'RUNNING')
    },

    screenshotExportDisabledReason() {
      return this.screenshotExportTimelineIds.length === 0
        ? this.$t('pages.video.dialogs.export.screenshots.noSelection')
        : null
    },

    screenshotTimelines() {
      return this.undoableStore.timelines.filter((t) => t.type.startsWith('screenshots'))
    },

    someTimelinesSelected() {
      return this.exportSelectedTimelineIds.length > 0 && !this.allTimelinesSelected
    },

    videoFileName() {
      return this.mainStore.video.split(/[\\/]/u).pop()
    }
  },

  watch: {
    drawerRail(newVal) {
      if (newVal) {
        this.drawerGroupsOpen = []
      }
    },

    // Vertical videos get the video column by default; the user can still
    // switch layouts from the drawer afterwards.
    isVerticalVideo: {
      handler(isVertical) {
        if (this.layout !== 'draggable') {
          this.layout = isVertical ? 'tibava-video-column' : 'tibava'
        }
      },

      immediate: true
    },

    jobMenuVisible(newVal) {
      clearTimeout(this.jobMenuHideTimeout)
      if (newVal) {
        this.jobMenuHideTimeout = setTimeout(() => {
          this.jobMenuVisible = false
          this.jobMenuHideTimeout = null
        }, 3000)
      }
    },

    'tempStore.jobs'(newVal, oldVal) {
      const filterProject = (jobs) =>
        IS_ELECTRON ? jobs.filter((j) => j.projectId === this.mainStore.id) : jobs
      const newProjectJobs = filterProject(newVal)
      const oldProjectJobs = filterProject(oldVal)

      const numNewErrors = newProjectJobs.filter((j) => j.status === 'ERROR').length
      const numOldErrors = oldProjectJobs.filter((j) => j.status === 'ERROR').length

      const numNewRunning = newProjectJobs.filter((j) => j.status === 'RUNNING').length
      const numOldRunning = oldProjectJobs.filter((j) => j.status === 'RUNNING').length
      if (numNewErrors !== numOldErrors || numNewRunning !== numOldRunning) {
        this.jobMenuVisible = true
      }

      const importDoneJobs = newVal.filter(
        (j) =>
          j.type === 'import-mediapkg-tracks' &&
          j.projectId === this.mainStore.id &&
          j.status === 'DONE'
      )
      const importDone = importDoneJobs[importDoneJobs.length - 1]
      if (importDone && importDone.id !== this.lastImportedMediaPkgTracksJobId) {
        this.lastImportedMediaPkgTracksJobId = importDone.id
        this.undoableStore.loadStore(this.mainStore.id)
      }
    }
  },

  created() {
    this.loadProject()
    this.undoableStore.loadStore(this.$route.params.id)

    // Register shortcuts / menu bar actions
    api.onUndoAction(() => {
      useUndoableStore().undo('undoable')
    })
    api.onRedoAction(() => {
      useUndoableStore().redo('undoable')
    })
    shortcuts.register(
      'z',
      () => {
        useUndoableStore().undo('undoable')
      },
      false,
      true
    )
    shortcuts.register(
      'z',
      () => {
        useUndoableStore().undo('undoable')
      },
      false,
      false,
      true
    )
    shortcuts.register(
      'z',
      () => {
        useUndoableStore().redo('undoable')
      },
      true,
      true
    )
    shortcuts.register(
      'z',
      () => {
        useUndoableStore().redo('undoable')
      },
      true,
      false,
      true
    )
  },

  beforeUnmount() {
    shortcuts.clear('z', false, true)
    shortcuts.clear('z', true, true)
    shortcuts.clear('z', true, false, true)
    shortcuts.clear('z', false, false, true)
    clearTimeout(this.jobMenuHideTimeout)
    api.unregisterVideoViewCallbacks()
  },

  methods: {
    exportAnnotationsCsv(includeScreenshots) {
      api.exportAnnotations(
        this.mainStore.id,
        includeScreenshots,
        Array.from(this.exportSelectedTimelineIds)
      )
      this.exportDialog = false
    },

    exportElan() {
      exportElanAnnotations(Array.from(this.exportSelectedTimelineIds))
      this.exportDialog = false
    },

    exportMediaPkg() {
      api.exportMediaPkg(this.mainStore.id, Array.from(this.exportSelectedTimelineIds))
      this.exportDialog = false
    },

    exportProject() {
      api.exportProject(this.mainStore.id)
      this.exportDialog = false
    },

    exportScreenshotsOnly() {
      api.exportScreenshots(this.mainStore.id, null, Array.from(this.screenshotExportTimelineIds))
      this.exportDialog = false
    },

    generateScreenshots() {
      this.genScreenshotDialog = false
      const frames = []
      let shotI = 0
      const timelineShots = this.screenshotPerShot
        ? this.undoableStore.shotTimelines.find((t) => t.id === this.screenshotShotTimeline).data
        : []

      for (let i = 0; i <= this.mainStore.videoDuration; i += 1) {
        if (i % this.screenshotInterval === 0) {
          const frame = Math.floor(i * this.mainStore.fps)

          while (
            this.screenshotPerShot &&
            shotI < timelineShots.length &&
            frame >= timelineShots[shotI].start
          ) {
            if (frame > timelineShots[shotI].end) {
              frames.push(
                Math.round(
                  timelineShots[shotI].start +
                    (timelineShots[shotI].end - timelineShots[shotI].start) / 2
                )
              )
            }
            shotI += 1
          }
          if (frame < this.mainStore.numFrames) {
            frames.push(frame)
          }
        }
      }
      this.undoableStore.generateScreenshots(frames)
    },

    homeClicked() {
      if (this.runningJobs) {
        this.leaveProjectDialog = true
        return
      }
      this.leaveProject()
    },

    importAnnotations() {
      this.undoableStore.importAnnotations()
    },

    importMediaPkgIntoProjectClicked() {
      api.importMediaPkgIntoProject(
        this.mainStore.id,
        this.importMediaPkgFile,
        Array.from(this.importMediaPkgSelectedTracks)
      )
      this.importMediaPkgDialog = false
      this.importMediaPkgFile = null
      this.importMediaPkgTracks = []
      this.importMediaPkgSelectedTracks = []
    },

    importTibava() {
      this.undoableStore.importTibava()
    },

    isGroupPartiallySelected(group) {
      const selected = group.timelines.filter((t) => this.exportSelectedTimelineIds.includes(t.id))
      return selected.length > 0 && selected.length < group.timelines.length
    },

    isGroupSelected(group) {
      return group.timelines.every((t) => this.exportSelectedTimelineIds.includes(t.id))
    },

    leaveProject() {
      this.leaveProjectDialog = false
      this.projectJobs
        .filter((j) => j.status === 'RUNNING')
        .forEach((j) => this.tempStore.terminateJob(j.id))
      this.$router.push('/')
      this.mainStore.$reset()
      this.tempStore.$reset()
      this.undoableStore.$reset()
      this.undoStore.reset()
    },

    loadImportMediaPkgTracks(file) {
      this.importMediaPkgTracks = []
      this.importMediaPkgSelectedTracks = []
      if (!file) return
      api.listMediaPkgTracks(file).then((tracks) => {
        this.importMediaPkgTracks = tracks
        this.importMediaPkgSelectedTracks = tracks.map((t) => t.trackName)
      })
    },

    async loadProject() {
      const projectId = this.$route.params.id
      // Warn about a missing video again each time the project is opened
      this.tempStore.ignoredMissingVideo = null
      try {
        await this.mainStore.loadStore(projectId)
      } catch (error) {
        api.logError(`Loading project ${projectId} failed: ${error}`)
      }

      // The layout is only rendered once the store holds this project's data.
      // A missing or unreadable project file leaves the previous project's data
      // (or none) in the store, so the ids differ and an error is shown instead.
      if (this.mainStore.id === projectId) {
        this.mainStoreLoaded = true
        if (!hasSeenTour()) {
          this.showTour()
        }
      } else {
        api.logError(`Project ${projectId} could not be loaded`)
        this.projectLoadFailed = true
      }
    },

    loadSubtitles() {
      this.undoableStore.loadSubtitles()
    },

    manageVocabulary() {
      this.$refs.vocabularyDialog.show()
    },

    openExportDialog() {
      this.exportSelectedTimelineIds = []
      this.screenshotExportTimelineIds = []
      this.exportTab = 'tracks'
      this.exportDialog = true
    },

    redo() {
      this.undoableStore.redo('undoable')
    },

    reportBug(jobId) {
      api.reportBug(jobId)
    },

    shotBoundaryDetectionClicked() {
      this.shotBoundaryDialog = false
      this.undoableStore.runShotBoundaryDetection()
    },

    async showTour() {
      // The tour points at elements of the tabbed layouts, which the draggable
      // layout does not have.
      if (this.layout === 'draggable') {
        this.layout = 'tibava'
      }
      await this.$nextTick()
      startTour()
    },

    statusToColor(status) {
      if (status === 'RUNNING') return 'yellow'
      else if (status === 'ERROR') return 'error'
      else if (status === 'DONE') return 'success'
      else if (status === 'CANCELED') return 'black'
      return 'white'
    },

    switchLanguage() {
      const locale = this.$i18n.locale === 'de' ? 'en' : 'de'
      this.$i18n.locale = locale
      localStorage.setItem('locale', locale)
    },

    switchLightMode() {
      const currentTheme = this.$vuetify.theme.global.name
      const nextTheme = currentTheme === 'dark' ? 'light' : 'dark'

      this.$vuetify.theme.global.name = nextTheme
      localStorage.setItem('theme', nextTheme)
    },

    toggleExportGroup(key) {
      this.exportGroupsExpanded = {
        ...this.exportGroupsExpanded,
        [key]: !this.exportGroupsExpanded[key]
      }
    },

    toggleSelectAllTimelines() {
      this.exportSelectedTimelineIds = this.allTimelinesSelected
        ? []
        : this.exportableTimelines.map((t) => t.id)
    },

    toggleSelectGroup(group) {
      const groupIds = group.timelines.map((t) => t.id)
      this.exportSelectedTimelineIds = this.isGroupSelected(group)
        ? this.exportSelectedTimelineIds.filter((id) => !groupIds.includes(id))
        : [...new Set([...this.exportSelectedTimelineIds, ...groupIds])]
    },

    undo() {
      this.undoableStore.undo('undoable')
    }
  }
}
</script>

<style scoped>
#main-content {
  padding-right: 60px !important;
}
</style>
