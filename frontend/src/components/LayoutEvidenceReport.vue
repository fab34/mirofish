<template>
  <section v-if="figures.length" class="evidence-section" aria-labelledby="evidence-title">
    <div class="evidence-header">
      <div>
        <p class="section-kicker">圖像證據</p>
        <h2 id="evidence-title">原圖與閱讀熱點</h2>
      </div>
      <button type="button" :disabled="!ready || exporting" @click="exportReport">
        {{ exporting ? '打包中…' : '下載圖文結案報告（HTML）' }}
      </button>
    </div>
    <div class="map-key" aria-label="圖例">
      <span><i class="key-dot attention"></i>可能先看到</span>
      <span><i class="key-dot friction"></i>易漏看／誤讀</span>
    </div>
    <p class="local-note">點圖上編號查看理由。熱點是 AI 依版面推估，不是實測眼動，也不代表注意力百分比。</p>
    <article v-for="(figure, index) in figures" :key="figure.originalUrl">
      <h3>圖 {{ index + 1 }}｜{{ figure.label }}</h3>
      <div class="evidence-pair">
        <figure>
          <img :src="figure.originalUrl" :alt="'圖 ' + (index + 1) + ' 原圖'">
          <figcaption>原圖 · <a :href="figure.originalUrl" :download="figure.label">下載原檔</a></figcaption>
        </figure>
        <figure>
          <div class="hotspot-map">
            <img :src="figure.previewUrl" :alt="'圖 ' + (index + 1) + ' 熱點底圖'">
            <button v-for="(point, pos) in figure.hotspots" :key="pos" type="button" class="hotspot"
              :class="[point.kind, { selected: selected[index] === pos }]"
              :style="{ left: point.x + '%', top: point.y + '%' }"
              :aria-pressed="selected[index] === pos"
              :aria-label="'熱點 ' + (pos + 1) + '：' + point.label"
              @click="selected[index] = selected[index] === pos ? -1 : pos">{{ pos + 1 }}</button>
          </div>
          <figcaption>閱讀熱點（AI 推估）</figcaption>
        </figure>
      </div>
      <ol v-if="figure.hotspots.length" class="point-list" aria-live="polite">
        <li v-for="(point, pos) in figure.hotspots" :key="pos"
          :class="[point.kind, { selected: selected[index] === pos }]">
          <strong>{{ point.kind === 'attention' ? '可能先看到' : '易漏看／誤讀' }}｜{{ point.label }}</strong>
          <p>{{ point.reason }}</p>
          <small>{{ point.corrected ? '位置經操作者校正' : 'AI 估計位置' }}</small>
        </li>
      </ol>
      <p v-else>這張圖沒有已記錄的熱點，不補做推測。</p>
    </article>
    <p class="local-note">原圖可在這個瀏覽器取用 7 天，並未存入雲端模擬專案。下載檔會包含原圖，請確認可分享的對象。</p>
    <p v-if="error" role="alert">{{ error }}</p>
  </section>
  <p v-else-if="imageProject && ready" class="local-note">這個瀏覽器沒有可附上的原圖和熱點。請從當初匯入圖片的瀏覽器開啟報告；已過保留期的圖片不會從雲端補回。</p>
</template>

<script setup>
import { ref, watch, onUnmounted } from 'vue'
import { getReport } from '../api/report'
import { readLayoutEvidence } from '../store/layoutEvidence.js'
import { downloadLayoutReport } from '../utils/layoutReport.js'
const props = defineProps({ projectId: String, reportId: String, ready: Boolean, imageProject: Boolean })
const figures = ref([])
const selected = ref({})
const exporting = ref(false)
const error = ref('')
function release() {
  for (const image of figures.value) {
    URL.revokeObjectURL(image.originalUrl)
    URL.revokeObjectURL(image.previewUrl)
  }
  figures.value = []
  selected.value = {}
}
let generation = 0
watch(() => props.projectId, async id => {
  const token = ++generation
  release()
  const data = await readLayoutEvidence(id)
  if (token !== generation) return
  figures.value = data.map(image => ({
    ...image, originalUrl: URL.createObjectURL(image.original), previewUrl: URL.createObjectURL(image.preview)
  }))
}, { immediate: true })
onUnmounted(() => { generation++; release() })
async function exportReport() {
  if (!props.ready || !figures.value.length || exporting.value) return
  exporting.value = true
  error.value = ''
  try {
    const response = await getReport(props.reportId)
    const report = response.data
    if (!response.success || report?.status !== 'completed' || !report.markdown_content) throw new Error('report not ready')
    await downloadLayoutReport({ title: report.outline?.title || 'MiroFish 結案報告',
      markdown: report.markdown_content, reportId: props.reportId, images: figures.value })
  } catch { error.value = '結案報告未能下載。請確認報告已完成後再試。' }
  finally { exporting.value = false }
}
</script>

<style scoped>
.evidence-section{margin:24px 0 32px;padding:18px;border:1px solid #d6dde3;border-radius:12px;font:16px/1.55 system-ui,sans-serif;color:#202932}
.evidence-header{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.section-kicker,.local-note,small{font-size:14px}.section-kicker{color:#4d626e;margin:0}
h2{margin:4px 0;font-size:22px}h3{font-size:17px;overflow-wrap:anywhere}
button{font:inherit;border:1px solid #455f74;background:#f5f8fa;color:#173449;padding:8px 12px;border-radius:7px}
button:disabled{opacity:.5}.evidence-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
figure{margin:0}figcaption{margin-top:5px;font-size:14px}img{display:block;width:100%;height:auto}
.hotspot-map{position:relative}.hotspot{position:absolute;transform:translate(-50%,-50%);display:grid;place-items:center;background:#194e87;color:white;border:2px solid white;border-radius:50%;width:25px;height:25px;font:bold 14px system-ui}
.hotspot.friction{background:#9f3b24}
.hotspot{padding:0;cursor:pointer;isolation:isolate}
.hotspot::before{position:absolute;inset:-14px;content:'';border-radius:50%;background:radial-gradient(circle,#337abd8c,transparent 70%);z-index:-1;pointer-events:none}
.hotspot.friction::before{background:radial-gradient(circle,#e35f4da6,transparent 70%)}
.hotspot.selected,.hotspot:focus-visible{outline:3px solid #172c3b;z-index:2}
.map-key{display:flex;flex-wrap:wrap;gap:8px 20px;margin-top:12px;font-size:14px}
.key-dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;background:#194e87}
.key-dot.friction{background:#9f3b24}
.point-list{padding-left:26px}
.point-list li{padding:8px 10px;margin:8px 0;border-left:3px solid #194e87;background:#f4f7fb}
.point-list li.friction{border-color:#9f3b24;background:#fbf5f1}
.point-list li.selected{outline:2px solid #172c3b}
.point-list li p{margin:2px 0}.local-note{color:#4d626e;margin:12px 0 0}
@media(max-width:760px){.evidence-pair{grid-template-columns:1fr}}
</style>
