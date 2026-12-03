/**
 * Temporary storage for pending file uploads and requirements.
 * Used when launching the engine from the homepage - stores data
 * before navigating to Process page where the API call is made.
 */
import { reactive, markRaw, toRaw } from 'vue'

const state = reactive({
  files: [],
  simulationRequirement: '',
  images: [],
  isPending: false
})

export function setPendingUpload(files, requirement, images = []) {
  state.files = files
  state.simulationRequirement = requirement
  state.images = markRaw(toRaw(images))
  state.isPending = true
}

export function getPendingUpload() {
  return {
    files: state.files,
    simulationRequirement: state.simulationRequirement,
    images: state.images,
    isPending: state.isPending
  }
}

export function clearPendingUpload() {
  state.files = []
  state.simulationRequirement = ''
  state.images = []
  state.isPending = false
}

export default state
