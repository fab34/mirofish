<template>
  <section v-if="items.length || error || adding" class="layout-review" aria-labelledby="layout-review-title">
    <h2 id="layout-review-title">排版試讀｜圖片與閱讀熱點</h2>
    <p>先看圖、修正摘要，再用模擬角色檢查閱讀順序與理解落差。</p>
    <p v-if="adding" class="notice" role="status">正在這台裝置處理圖片，原檔不會被修改…</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <template v-if="items.length">
      <p v-if="items.length === 2" class="notice">如果是兩個版型，可對照兩張圖的標記，再決定採用哪些評論。</p>
      <div class="image-comparison" :class="{ paired: items.length === 2 }">
      <article v-for="(item, i) in items" :key="item.url" class="image-card">
        <header><strong>圖 {{ i + 1 }}</strong><span class="file-name">{{ item.file.name }}</span>
          <button type="button" :disabled="busy || adding" @click="remove(i)" :aria-label="'移除圖 ' + (i + 1)">移除</button>
        </header>
        <p v-if="item.originalBytes" class="notice">已在瀏覽器壓縮：{{ mib(item.originalBytes) }} → {{ mib(item.file.size) }} MiB，原檔未修改。</p>
        <div class="preview" :class="{ locating: editing?.image === i }" @click="placeHotspot(i, $event)">
          <img :src="item.url" :alt="'上傳的圖 ' + (i + 1)">
          <button v-for="(h, j) in reports[i]?.hotspots || []" :key="j" type="button" class="point"
                :class="h.kind" :aria-label="'校正熱點 ' + (j + 1) + '：' + h.label"
                :style="{left: h.x + '%', top: h.y + '%'}" @click.stop="beginLocate(i,j)">{{ j + 1 }}</button>
        </div>
        <ol v-if="reports[i]?.hotspots?.length" class="point-list">
          <li v-for="(h, j) in reports[i].hotspots" :key="j">
            <strong>{{ h.kind === 'attention' ? '可能先看到' : '易漏看／誤讀' }}｜{{ h.label }}</strong>：{{ h.reason }} <small>（圖 {{ i + 1 }}・{{ j + 1 }}）</small>
          </li>
        </ol>
        <div v-if="editing?.image === i" class="review-form">
          <p role="status">正在校正熱點 {{ editing.point + 1 }}。可以點圖定位，或輸入從左上角起算的百分比。</p>
          <label>橫向位置（%）<input v-model.number="editing.x" type="number" min="0" max="100" step="0.1"></label>
          <label>縱向位置（%）<input v-model.number="editing.y" type="number" min="0" max="100" step="0.1"></label>
          <div class="review-controls">
            <button type="button" @click="saveLocation">確認位置</button>
            <button type="button" @click="editing = null">取消</button>
          </div>
        </div>
      </article>
      </div>
      <p v-if="reports.length" class="notice">熱點是 AI 根據排版做的推估，不是眼動測量、觀看順序或實測比例。</p>
      <div class="review-form" v-if="items.length">
        <label>目標讀者
          <input v-model.trim="audience" :disabled="busy || adding" maxlength="300" placeholder="例如：熟齡會員、首次接觸品牌的人">
        </label>
        <label>閱讀情境
          <select v-model="context" :disabled="busy || adding">
            <option>紙本自行閱讀</option><option>專人現場帶看後翻閱</option>
            <option>手機快速瀏覽</option><option>展場遠距閱讀</option><option>其他（於模擬問題中補充）</option>
          </select>
        </label>
      </div>
      <div class="review-controls">
        <button v-if="enabled" type="button" :disabled="busy || adding || !audience.trim()" @click="analyze">
          {{ busy ? '分析中…' : '同意將圖片傳送到 OpenAI 並分析' }}
        </button>
        <button type="button" :disabled="busy || adding" @click="draft = true">自行撰寫摘要</button>
      </div>
      <p v-if="enabled" class="notice">按分析才會傳送去除中繼資料的圖片，可能產生 API 費用。請只選你有權傳送的圖片。原圖不會加入模擬專案。</p>
      <p v-else class="notice">圖片 AI 分析尚未啟用。你仍可以手動填寫摘要，圖片不會離開瀏覽器。</p>
      <div v-if="draft" class="review-form">
        <label>摘要（確認前可修改）
          <textarea v-model="summary" rows="7" maxlength="20000" placeholder="寫下圖面確實能看到的內容、排版判讀與想驗證的問題。"></textarea>
        </label>
        <button type="button" :disabled="!summary.trim() || !audience.trim() || busy || adding || !!editing" @click="approve">
          {{ accepted ? '已採用，可開始模擬' : '確認摘要，加入模擬' }}
        </button>
        <p v-if="accepted" role="status">已加入確認後的文字，不會送出原圖或直接啟動模擬。</p>
      </div>
    </template>
  </section>
</template>

<script setup>
import { onMounted, onUnmounted, ref, watch } from 'vue'
import service from '../api/index'
import { prepareLayoutImage } from '../utils/imageIntake.js'
import { packLayoutEvidence } from '../store/layoutEvidence.js'

const emit = defineEmits(['state', 'availability'])
const items = ref([])
const summary = ref('')
const reports = ref([])
const audience = ref('')
const context = ref('紙本自行閱讀')
const draft = ref(false)
const busy = ref(false)
const adding = ref(false)
let disposed = false
const mib = bytes => (bytes / 1024 / 1024).toFixed(1)
const enabled = ref(false)
const accepted = ref(false)
const error = ref('')
const editing = ref(null)
let controller

function invalidate() {
  accepted.value = false
  emit('state', { pending: items.value.length > 0, file: null, audience: '', context: '' })
}
watch(summary, invalidate, { flush: 'sync' })
watch([audience, context], () => {
  if (reports.value.length) {
    reports.value = []
    editing.value = null
    summary.value = ''
    draft.value = false
    error.value = '受眾或情境已變更，請重新分析，或自行撰寫摘要。'
  }
  invalidate()
}, { flush: 'sync' })

onMounted(async () => {
  try {
    enabled.value = (await service.get('/api/image-review/status')).data?.enabled === true
  } catch { enabled.value = false }
  emit('availability', enabled.value)
})
onUnmounted(() => {
  disposed = true
  controller?.abort()
  for (const item of items.value) URL.revokeObjectURL(item.url)
})
function reset() {
  editing.value = null
  summary.value = ''
  reports.value = []
  draft.value = false
  invalidate()
}
async function add(incoming) {
  if (busy.value || adding.value) {
    error.value = '圖片處理中，完成後再加入其他圖片。'
    return
  }
  error.value = ''
  adding.value = true
  try {
    for (const file of Array.from(incoming || [])) {
      if (!/\.(jpe?g|png)$/i.test(file.name) || (file.type && !['image/jpeg','image/png'].includes(file.type))) {
        error.value = '這個檔案不是可辨識的 JPG 或 PNG。'
        continue
      }
      if (items.value.length >= 2) {
        error.value = '一次最多可分析 2 張。'
        break
      }
      try {
        const result = await prepareLayoutImage(file)
        if (disposed) return
        items.value.push({ ...result, originalFile: file, url: URL.createObjectURL(result.file) })
        reset()
      } catch (err) { error.value = err.message }
    }
  } finally {
    adding.value = false
  }
}
defineExpose({ add })
function remove(index) {
  const [item] = items.value.splice(index, 1)
  URL.revokeObjectURL(item.url)
  error.value = ''
  reset()
}
async function analyze() {
  if (!enabled.value || !items.value.length || !audience.value.trim() || busy.value || adding.value) return
  const data = new FormData()
  data.set('consent', 'true')
  data.set('audience', audience.value.trim())
  data.set('context', context.value)
  items.value.forEach(item => data.append('images', item.file))
  controller = new AbortController()
  busy.value = true
  error.value = ''
  editing.value = null
  try {
    const reply = await service.post('/api/image-review/analyze', data, {
      headers: { 'Content-Type': 'multipart/form-data', 'X-MiroFish-Intent': 'analyze-layout' },
      signal: controller.signal,
    })
    reports.value = reply.data.images
    summary.value = reports.value.map(r =>
      `## 圖 ${r.index}\n\n### 圖面觀察\n${r.observations}\n\n### 排版判讀（AI 推估）\n${r.layout}\n\n### 可驗證的調整建議\n${r.fixes}`
    ).join('\n\n')
    draft.value = true
  } catch (e) {
    if (!controller.signal.aborted) {
      error.value = e.response?.data?.error || '圖片分析未完成。可以再試一次，或自行填寫摘要。'
      draft.value = true
    }
  } finally { busy.value = false }
}
function beginLocate(image, point) {
  if (busy.value) return
  const h = reports.value[image].hotspots[point]
  editing.value = { image, point, x: h.x, y: h.y }
}
function placeHotspot(image, event) {
  if (editing.value?.image !== image) return
  const target = event.currentTarget.querySelector('img')
  const bounds = target?.getBoundingClientRect()
  if (!bounds?.width || !bounds.height) return
  const percent = (value, start, size) => Math.max(0, Math.min(100, Math.round((value-start)*1000/size)/10))
  editing.value.x = percent(event.clientX, bounds.left, bounds.width)
  editing.value.y = percent(event.clientY, bounds.top, bounds.height)
}
function saveLocation() {
  const position = editing.value
  if (!position || ![position.x, position.y].every(v => typeof v === 'number' && v >= 0 && v <= 100)) {
    error.value = '橫向及縱向位置都須介於 0 到 100。'
    return
  }
  const h = reports.value[position.image]?.hotspots[position.point]
  if (!h) return
  Object.assign(h,{x:position.x,y:position.y,corrected:true})
  editing.value = null
  error.value = ''
  invalidate()
}
function visualEvidence() {
  return reports.value.flatMap((r) => r.hotspots.map((h,j) =>
    `- [圖${r.index}・${j+1}] 由左上起 x=${h.x}%、y=${h.y}%；${h.corrected ? '位置經操作者校正' : '位置為 AI 推估，未經核實'}；${h.kind === 'attention' ? '可能先看到' : '易漏看／誤讀'}：${h.label}。模型給出的依據：${h.reason}`
  )).join('\n')
}
function approve() {
  if (!summary.value.trim() || !audience.value.trim()) return
  const evidence = visualEvidence()
  const text = '# 排版素材摘要（已由操作者確認）\n\n' + summary.value.trim()
    + (evidence ? '\n\n## 原圖定位（非眼動實測）\n' + evidence : '')

  const file = new File([text], '排版素材摘要.md', { type: 'text/markdown' })
  accepted.value = true
  emit('state', { pending: false, file, audience: audience.value.trim(), context: context.value,
    images: packLayoutEvidence(items.value, reports.value) })
}
</script>

<style scoped>
.layout-review { margin-top: 20px; padding: 16px; border: 1px solid #d8dce1; border-radius: 10px; color: #182431; background: #fff; font: 14px/1.55 system-ui, "PingFang TC", sans-serif; }
h2 { font-size: 18px; margin: 0 0 4px; }
p { margin: 6px 0; }
button, input, select, textarea { min-width: 0; font: inherit; }
button { padding: 6px 10px; border: 1px solid #74899c; border-radius: 5px; background: #f1f6fb; color: #102b3c; cursor: pointer; }
button:disabled { opacity: .65; cursor: not-allowed; }
.image-card { border: 1px solid #d8dce1; padding: 8px; margin: 10px 0; border-radius: 6px; }
header { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.file-name { flex: 1; overflow-wrap: anywhere; }
.preview { position: relative; width: fit-content; max-width: 100%; margin: auto; }
.preview img { display: block; max-width: 100%; height: auto; border-radius: 4px; image-orientation: from-image; }
.image-comparison { display: grid; gap: 8px; }
@media (min-width: 670px) { .image-comparison.paired { grid-template-columns: repeat(2, minmax(0,1fr)); align-items: start; } }
.preview.locating { cursor: crosshair; }
.point { padding: 0; position: absolute; transform: translate(-50%, -50%); display: grid; place-items: center; min-width: 25px; height: 25px; font-weight: 700; border-radius: 50%; border: 2px solid white; color: white; box-shadow: 0 0 0 5px #174b8885; background: #174b88; cursor: pointer; }
.point.friction { background: #982f14; box-shadow: 0 0 0 5px #982f1485; }
.point-list { margin: 10px 0 2px; padding-left: 27px; }
small { font-size: 14px; }
.review-controls { display: flex; flex-wrap: wrap; gap: 8px; }
.review-form { display: grid; gap: 8px; margin-top: 12px; }
.review-form label { display: grid; gap: 4px; }
.review-form input, .review-form select, .review-form textarea { width: 100%; border: 1px solid #9bacb9; border-radius: 4px; padding: 6px; }
.error { color: #8d240f; }
.notice { color: #425362; }
</style>
