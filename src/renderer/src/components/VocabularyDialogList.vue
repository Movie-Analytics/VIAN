<template>
  <SplitterContainer :inital-panel1-percent="33">
    <template #panel1>
      <v-col class="list-column">
        <v-list active-class="v-list-item--active">
          <VocabularyDialogListItem
            v-for="item in items"
            :key="item.id"
            :item="item"
            :is-editing="item.id === editVocabularyId"
            :is-selected="item.id === selectedVocabularyId"
            show-export
            @edit="startEdit('vocabulary', item.id)"
            @save="saveEdit"
            @cancel="cancelEdit"
            @export="exportToFile"
            @duplicate="duplicateVocabulary"
            @delete="confirmDelete('vocabulary', item.id)"
            @select="select('vocabulary', item)"
          />

          <v-list-item
            :title="
              $t('components.vocabularyDialogList.add', {
                itemType: $t('components.vocabularyDialogList.types.vocabulary')
              })
            "
            prepend-icon="mdi-plus"
            @click="addVocabulary"
          />
        </v-list>
      </v-col>
    </template>

    <template #panel2>
      <v-col v-if="selectedVocabularyId" class="list-column">
        <v-list active-class="v-list-item--active">
          <VocabularyDialogListItem
            v-for="item in selectedVocabulary.categories"
            :key="item.id"
            :item="item"
            :is-editing="item.id === editCategoryId"
            :error-message="item.id === editCategoryId ? categoryError : ''"
            :is-selected="item.id === selectedCategoryId"
            @edit="startEdit('category', item.id)"
            @save="saveEdit"
            @cancel="cancelEdit"
            @delete="confirmDelete('category', item.id)"
            @select="select('category', item)"
          />

          <v-list-item
            :title="
              $t('components.vocabularyDialogList.add', {
                itemType: $t('components.vocabularyDialogList.types.category')
              })
            "
            prepend-icon="mdi-plus"
            @click="addCategory"
          />
        </v-list>
      </v-col>

      <v-spacer v-else></v-spacer>
    </template>
  </SplitterContainer>

  <ConfirmDialog ref="confirmDialog" />
</template>

<script>
import { exportVocabJson } from '@renderer/importexport'
import { mapStores } from 'pinia'
import { useUndoableStore } from '@renderer/stores/undoable'

import ConfirmDialog from '@renderer/components/ConfirmDialog.vue'
import SplitterContainer from '@renderer/components/SplitterContainer.vue'
import VocabularyDialogListItem from '@renderer/components/VocabularyDialogListItem.vue'

export default {
  name: 'VocabularyDialogList',
  components: { ConfirmDialog, SplitterContainer, VocabularyDialogListItem },

  props: {
    id: { type: [String, null], required: true },
    items: { type: Array, required: true }
  },

  data() {
    return {
      categoryError: '',
      editAfterCreation: false,
      editCategoryId: null,
      editVocabularyId: null,
      selectedCategory: null,
      selectedCategoryId: null,
      selectedVocabulary: null,
      selectedVocabularyId: null
    }
  },

  computed: {
    ...mapStores(useUndoableStore)
  },

  methods: {
    addCategory() {
      // A category name that could not be saved is still being edited
      if (this.editCategoryId) return
      const itemType = this.$t('components.vocabularyDialogList.types.category')
      this.editCategoryId = this.undoableStore.vocabularyAdd(
        this.selectedVocabularyId,
        this.$t('components.vocabularyDialogList.new', { itemType })
      )
      this.editAfterCreation = true
    },

    addVocabulary() {
      const itemType = this.$t('components.vocabularyDialogList.types.vocabulary')
      this.editVocabularyId = this.undoableStore.vocabularyAdd(
        this.id,
        this.$t('components.vocabularyDialogList.new', { itemType })
      )
      this.editAfterCreation = true
    },

    cancelEdit() {
      if (this.editVocabularyId && this.editAfterCreation) {
        this.deleteVocabulary(this.editVocabularyId)
      } else if (this.editCategoryId && this.editAfterCreation) {
        this.deleteCategory(this.editCategoryId)
      }
      this.editVocabularyId = null
      this.editCategoryId = null
      this.editAfterCreation = false
      this.categoryError = ''
    },

    async confirmDelete(itemType, id) {
      const confirmed = await this.$refs.confirmDialog.show({
        text: this.$t('components.vocabularyDialogList.deleteWarningText'),
        title: this.$t('components.vocabularyDialogList.deleteWarningTitle')
      })
      if (!confirmed) return

      if (itemType === 'vocabulary') {
        this.deleteVocabulary(id)
      } else {
        this.deleteCategory(id)
      }
    },

    deleteCategory(id) {
      this.undoableStore.vocabularyDelete(id)
      this.selectedCategoryId = null
      this.selectedCategory = null
    },

    deleteVocabulary(id) {
      this.undoableStore.vocabularyDelete(id)
      this.selectedVocabularyId = null
      this.selectedVocabulary = null
    },

    duplicateVocabulary(id) {
      this.undoableStore.duplicateVocabulary(id)
    },

    exportToFile(id) {
      exportVocabJson(this.undoableStore.vocabularies.find((v) => v.id === id))
    },

    saveEdit(newName) {
      if (
        this.editCategoryId &&
        this.undoableStore.vocabularyNameTaken(this.editCategoryId, newName)
      ) {
        this.categoryError = this.$t('components.vocabularyDialogList.categoryNameTaken')
        return
      }
      if (this.editVocabularyId) {
        this.undoableStore.vocabularyRename(this.editVocabularyId, newName)
      } else if (this.editCategoryId) {
        this.undoableStore.vocabularyRename(this.editCategoryId, newName)
      }
      this.editAfterCreation = false
      this.cancelEdit()
    },

    select(itemType, item) {
      if (itemType === 'vocabulary') {
        this.selectedVocabularyId = item.id
        this.selectedVocabulary = item
      } else if (itemType === 'category') {
        this.selectedCategoryId = item.id
        this.selectedCategory = item
      }
    },

    startEdit(itemType, id) {
      if (itemType === 'vocabulary') {
        this.editVocabularyId = id
      } else if (itemType === 'category') {
        if (this.editCategoryId && this.editCategoryId !== id) return
        this.editCategoryId = id
      }
    }
  }
}
</script>

<style scoped>
.list-column {
  max-height: calc(90vh - 148px);
  overflow-y: auto;
  padding: 4px;
}
</style>
