<template>
  <v-chip class="editable-chip ma-1 pr-1" @click="$emit('edit')">
    <template v-if="isEditing">
      <v-text-field
        ref="name"
        v-model="editValue"
        density="compact"
        min-width="150"
        class="tag-input"
        :error="!!errorMessage"
        @click.stop=""
        @keydown.stop=""
        @keyup.stop=""
        @keyup.enter="$emit('save', editValue)"
        @blur="$emit('save', editValue)"
      />

      <v-btn
        v-tooltip="{
          text: $t('components.vocabularyDialogListItem.tooltips.cancel'),
          location: 'bottom'
        }"
        icon="mdi-close"
        variant="text"
        size="x-small"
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
        size="x-small"
        :aria-label="$t('components.vocabularyDialogListItem.tooltips.save')"
        @mousedown.prevent
        @click.stop="$emit('save', editValue)"
      />
    </template>

    <template v-else>
      <div class="tag-name">
        {{ item.name }}
      </div>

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
            :title="$t('components.vocabularyDialogListItem.tooltips.deleteItem')"
            @click.stop="$emit('delete', item.id)"
          ></v-list-item>
        </v-list>
      </v-menu>
    </template>
  </v-chip>
</template>

<script>
import { mapStores } from 'pinia'
import { useUndoableStore } from '@renderer/stores/undoable'

export default {
  name: 'VocabularyDialogTag',

  props: {
    errorMessage: {
      type: String,
      default: ''
    },

    isEditing: {
      type: Boolean
    },

    item: {
      type: Object,
      required: true
    }
  },

  emits: ['cancel', 'edit', 'save', 'delete'],

  data() {
    return {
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
  }
}
</script>

<style scoped>
.editable-chip .v-text-field :deep(.v-field__input) {
  padding: 0;
}
.editable-chip .v-text-field :deep(.v-input__details) {
  display: none;
}
.editable-chip {
  max-width: calc(100% - 20px);
}
:deep(.v-chip__content) {
  max-width: 100%;
}
.editable-chip .tag-name {
  max-width: calc(100%-28px);
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
