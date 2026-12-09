<template>
  <v-list-item
    :active="isSelected"
    :class="{ 'category-container': item.tags }"
    @click="$emit('select')"
  >
    <v-list-item-title v-if="isEditing">
      <v-text-field
        ref="name"
        v-model="editValue"
        density="compact"
        :error-messages="errorMessage"
        :hide-details="!errorMessage"
        @click.stop=""
        @keydown.stop=""
        @keyup.stop=""
        @keyup.enter="$emit('save', editValue)"
        @blur="$emit('save', editValue)"
      />
    </v-list-item-title>

    <v-list-item-title v-else>
      {{ item.name }}
    </v-list-item-title>

    <template #append>
      <div v-if="isEditing" class="d-flex">
        <v-btn
          v-tooltip="{
            text: $t('components.vocabularyDialogListItem.tooltips.cancel'),
            location: 'bottom'
          }"
          icon="mdi-close"
          variant="text"
          size="small"
          :aria-label="$t('components.vocabularyDialogListItem.tooltips.cancel')"
          @mousedown.prevent
          @click.stop="$emit('cancel')"
        />

        <v-btn
          v-tooltip="{
            text: $t('components.vocabularyDialogListItem.tooltips.save'),
            location: 'bottom'
          }"
          icon="mdi-check"
          variant="text"
          size="small"
          :aria-label="$t('components.vocabularyDialogListItem.tooltips.save')"
          @mousedown.prevent
          @click.stop="$emit('save', editValue)"
        />
      </div>

      <div v-else class="d-flex">
        <v-menu>
          <template #activator="{ props }">
            <v-btn variant="text" density="compact" icon v-bind="props">
              <v-icon>mdi-dots-vertical</v-icon>
            </v-btn>
          </template>

          <v-list class="pb-0 pt-0">
            <v-list-item
              :title="$t('components.vocabularyDialogListItem.tooltips.editItem')"
              @click.stop="$emit('edit')"
            ></v-list-item>

            <v-list-item
              v-if="showExport"
              :title="$t('components.vocabularyDialogListItem.tooltips.exportItem')"
              @click.stop="$emit('export', item.id)"
            ></v-list-item>

            <v-list-item
              v-if="showExport"
              :title="$t('components.vocabularyDialogListItem.tooltips.duplicateItem')"
              @click.stop="$emit('duplicate', item.id)"
            ></v-list-item>

            <v-list-item
              :title="$t('components.vocabularyDialogListItem.tooltips.deleteItem')"
              @click.stop="$emit('delete', item.id)"
            ></v-list-item>
          </v-list>
        </v-menu>
      </div>
    </template>
  </v-list-item>

  <v-list-item v-if="item.tags" class="tag-container">
    <v-list>
      <VocabularyDialogTag
        v-for="tag in item.tags"
        :key="tag.id"
        :item="tag"
        :is-editing="tag.id === editTagId"
        :error-message="tag.id === editTagId ? editError : ''"
        :draggable="tag.id !== editTagId"
        @edit="startEdit(tag.id)"
        @save="saveEdit"
        @delete="confirmDeleteTag(tag.id)"
        @cancel="cancelEdit"
        @dragstart="dragStart($event, tag.id)"
        @dragend="dragEnd"
        @dragover="dragOver"
        @drop="dragDrop($event, tag.id)"
      ></VocabularyDialogTag>

      <v-chip
        variant="outlined"
        prepend-icon="mdi-plus"
        class="ma-1"
        @mousedown.prevent
        @click="addTag"
      >
        {{
          $t('components.vocabularyDialogList.add', {
            itemType: $t('components.vocabularyDialogList.types.tag')
          })
        }}
      </v-chip>

      <div v-if="editError" class="px-1 text-caption text-error">{{ editError }}</div>
    </v-list>
  </v-list-item>

  <ConfirmDialog ref="confirmDialog" />
</template>

<script>
import ConfirmDialog from '@renderer/components/ConfirmDialog.vue'
import VocabularyDialogTag from '@renderer/components/VocabularyDialogTag.vue'
import { mapStores } from 'pinia'
import { useUndoableStore } from '@renderer/stores/undoable'

export default {
  name: 'VocabularyDialogListItem',
  components: { ConfirmDialog, VocabularyDialogTag },

  props: {
    errorMessage: {
      type: String,
      default: ''
    },

    isEditing: {
      type: Boolean
    },

    isSelected: {
      type: Boolean
    },

    item: {
      type: Object,
      required: true
    },

    showExport: {
      type: Boolean
    }
  },

  emits: ['select', 'edit', 'save', 'cancel', 'export', 'duplicate', 'delete'],

  data() {
    return {
      editAfterCreation: false,
      editError: '',
      editTagId: null,
      editValue: ''
    }
  },

  computed: {
    ...mapStores(useUndoableStore)
  },

  watch: {
    // Keep editing a name that could not be saved
    async errorMessage(newVal) {
      if (newVal) {
        await this.$nextTick()
        this.$refs.name.focus()
      }
    },

    async isEditing(newVal) {
      if (newVal) {
        await this.$nextTick()
        this.$refs.name.focus()
        this.$refs.name.select()
      }
    }
  },

  async mounted() {
    this.editValue = this.item.name
    if (this.isEditing) {
      await this.$nextTick()
      this.$refs.name.focus()
      this.$refs.name.select()
    }
  },

  methods: {
    addTag() {
      // Saving on blur here rather than on mousedown keeps the layout still
      // until the click lands; otherwise the edited chip shrinks and moves
      // this button away from the pointer before the click fires
      document.activeElement?.blur()
      // A tag name that could not be saved is still being edited
      if (this.editTagId) return
      const itemType = this.$t('components.vocabularyDialogList.types.tag')
      this.editTagId = this.undoableStore.vocabularyAdd(
        this.item.id,
        this.$t('components.vocabularyDialogList.new', { itemType })
      )
      this.editAfterCreation = true
    },

    cancelEdit() {
      if (this.editAfterCreation) {
        this.deleteTag(this.editTagId)
      }
      this.editTagId = null
      this.editAfterCreation = false
      this.editError = ''
    },

    async confirmDeleteTag(id) {
      const confirmed = await this.$refs.confirmDialog.show({
        text: this.$t('components.vocabularyDialogListItem.deleteWarningText'),
        title: this.$t('components.vocabularyDialogListItem.deleteWarningTitle')
      })
      if (!confirmed) return

      this.deleteTag(id)
    },

    deleteTag(id) {
      this.undoableStore.vocabularyDelete(id)
    },

    dragDrop(e, id) {
      e.preventDefault()
      const draggedId = e.dataTransfer.getData('text/plain')
      if (draggedId !== id) {
        const index = this.item.tags.findIndex((t) => t.id === id)
        this.undoableStore.reorderTags(this.item.id, draggedId, index)
      }
    },

    dragEnd(e) {
      e.target.style.opacity = '1'
    },

    dragOver(e) {
      e.preventDefault()
    },

    dragStart(e, id) {
      e.dataTransfer.setData('text/plain', id)
      e.dataTransfer.effectAllowed = 'move'
      e.target.style.opacity = '0.5'
    },

    saveEdit(newName) {
      if (!this.editTagId) return
      if (this.undoableStore.vocabularyNameTaken(this.editTagId, newName)) {
        this.editError = this.$t('components.vocabularyDialogList.tagNameTaken')
        return
      }
      this.undoableStore.vocabularyRename(this.editTagId, newName)
      this.editAfterCreation = false
      this.cancelEdit()
    },

    startEdit(id) {
      if (this.editTagId && this.editTagId !== id) return
      this.editTagId = id
    }
  }
}
</script>

<style scoped>
.v-text-field :deep(.v-field__input) {
  padding: 0;
}
.tag-container {
  padding: 0 12px !important;
  margin-bottom: 8px;
  border-radius: 0 0 4px 4px !important;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-top: 0;
}
.category-container {
  border-radius: 4px 4px 0 0 !important;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-bottom: 0;
}
</style>
