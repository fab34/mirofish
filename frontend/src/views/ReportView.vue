<template>
  <div class="main-view">
    <!-- Header -->
    <header class="app-header">
      <div class="header-left">
        <div class="brand" @click="router.push('/')">MIROFISH</div>
      </div>
      
      <div class="header-center">
        <div class="view-switcher">
          <button v-if="reportHtml" type="button" class="switch-btn"
            :class="{ active: showFinished }" @click="showFinished = true">結案報告</button>
          <button 
            v-for="mode in ['graph', 'split', 'workbench']" 
            :key="mode"
            class="switch-btn"
            :class="{ active: !showFinished && viewMode === mode }"
            @click="viewMode = mode; showFinished = false"
          >
            {{ { graph: '圖譜', split: '雙欄', workbench: '工作台' }[mode] }}
          </button>
        </div>
      </div>

      <div class="header-right">
        <div class="workflow-step">
          <span class="step-num">第 4／5 步</span>
          <span class="step-name">產出報告</span>
        </div>
        <div class="step-divider"></div>
        <span class="status-indicator" :class="statusClass">
          <span class="dot"></span>
          {{ statusText }}
        </span>
      </div>
    </header>

    <section v-if="showFinished && reportHtml" class="finished-reader" aria-label="完整結案報告">
      <div class="reader-toolbar">
        <label class="download-format">下載格式
          <select v-model="reportFormat" :disabled="downloadBusy" aria-label="下載格式">
            <option value="html">HTML · 圖文與可點目錄</option>
            <option value="md">Markdown（.md）· 可編輯文字</option>
            <option value="pdf">PDF · 固定版面，可列印</option>
          </select>
        </label>
        <button type="button" class="primary-report" :disabled="downloadBusy" @click="exportFinishedReport">
          {{ downloadBusy ? '正在製作 PDF…' : '下載' }}
        </button>
        <button type="button" @click="router.push({name: 'Interaction', params: {reportId: currentReportId}})">開始後續提問</button>
      </div>
      <p v-if="archivePaused" class="archive-pause" role="status">已暫停新的雲端保存。請先下載需要保留的報告；未保存的新結果可能無法在換裝置或重新整理後找回。</p>
      <p v-if="downloadError" class="download-error" role="alert">{{ downloadError }}</p>
      <iframe title="完整結案報告正文" sandbox :srcdoc="viewerHtml"></iframe>
    </section>
    <!-- Main Content Area -->
    <main v-show="!showFinished || !reportHtml" class="content-area">
      <!-- Left Panel: Graph -->
      <div class="panel-wrapper left" :style="leftPanelStyle">
        <GraphPanel 
          :graphData="graphData"
          :loading="graphLoading"
          :currentPhase="4"
          :isSimulating="false"
          @refresh="refreshGraph"
          @toggle-maximize="toggleMaximize('graph')"
        />
      </div>

      <!-- Right Panel: Step4 Report Generation -->
      <div class="panel-wrapper right" :style="rightPanelStyle">
        <Step4Report
          :reportId="currentReportId"
          :simulationId="simulationId"
          :systemLogs="systemLogs"
          @add-log="addLog"
          @update-status="updateStatus"
        />
      </div>
    </main>
  </div>
</template>

<script setup>
import { ref, shallowRef, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import GraphPanel from '../components/GraphPanel.vue'
import Step4Report from '../components/Step4Report.vue'
import { readLayoutEvidence } from '../store/layoutEvidence.js'
import { downloadPreparedReport, downloadReportBlob, prepareLayoutReport } from '../utils/layoutReport.js'
import { buildMarkdownCloseout } from '../utils/layoutMarkdown.js'
import { getProject, getGraphData } from '../api/graph'
import { getSimulation, getRunStatus } from '../api/simulation'
import { getReport } from '../api/report'
import service from '../api/index.js'

const route = useRoute()
const router = useRouter()

// Props
const props = defineProps({
  reportId: String
})

// Layout State - default to workbench view
const viewMode = ref('workbench')

// Data State
const currentReportId = ref(route.params.reportId)
const simulationId = ref(null)
const evidenceProjectId = ref(null)
const reportHtml = ref('')
const reportFilenameTitle = ref('')
const reportFilenameDate = ref('')
const reportPayload = shallowRef(null)
const archivePaused = ref(false)
const reportFormat = ref('html')
const downloadBusy = ref(false)
const downloadError = ref('')
async function exportFinishedReport(){
  if(!reportHtml.value || !reportPayload.value || downloadBusy.value)return
  downloadError.value=''
  const title=reportFilenameTitle.value, day=reportFilenameDate.value, format=reportFormat.value
  const frame=reportHtml.value, data=reportPayload.value
  if(format==='html'){downloadPreparedReport(frame,title,day);return}
  if(format==='md'){
    const blob=new Blob([buildMarkdownCloseout(data)],{type:'text/markdown;charset=utf-8'})
    downloadReportBlob(blob,title,day,'md');return
  }
  if(format==='pdf'){
    downloadBusy.value=true
    try {
      const {renderReportPdf} = await import('../utils/layoutPrintPdf.js')
      const blob = await renderReportPdf(frame)
      if(frame===reportHtml.value)downloadReportBlob(blob,title,day,'pdf')
    } catch {
      if(frame===reportHtml.value)downloadError.value='這份 PDF 未能產出。你可以重試，或改下載 HTML 保留原圖與熱力圖。'
    } finally { downloadBusy.value=false }
  }
}

const showFinished = ref(false)
// Relative fragment links otherwise resolve against the hosting app, not srcdoc.
const viewerHtml = computed(() => reportHtml.value.replace("<head>", "<head><base href=\"about:srcdoc\">"))
let loadSequence = 0
const imageProject = computed(() => String(projectData.value?.simulation_requirement || "").includes("進行排版試讀"))
const projectData = ref(null)
const graphData = ref(null)
const graphLoading = ref(false)
const systemLogs = ref([])
const currentStatus = ref('processing') // processing | completed | error

// --- Computed Layout Styles ---
const leftPanelStyle = computed(() => {
  if (viewMode.value === 'graph') return { width: '100%', opacity: 1, transform: 'translateX(0)' }
  if (viewMode.value === 'workbench') return { width: '0%', opacity: 0, transform: 'translateX(-20px)' }
  return { width: '50%', opacity: 1, transform: 'translateX(0)' }
})

const rightPanelStyle = computed(() => {
  if (viewMode.value === 'workbench') return { width: '100%', opacity: 1, transform: 'translateX(0)' }
  if (viewMode.value === 'graph') return { width: '0%', opacity: 0, transform: 'translateX(20px)' }
  return { width: '50%', opacity: 1, transform: 'translateX(0)' }
})

// --- Status Computed ---
const statusClass = computed(() => {
  return currentStatus.value
})

const statusText = computed(() => {
  if (currentStatus.value === 'error') return '發生錯誤'
  if (currentStatus.value === 'completed') return '已完成'
  return '產生中'
})

// --- Helpers ---
const addLog = (msg) => {
  const time = new Date().toLocaleTimeString('zh-TW', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }) + '.' + new Date().getMilliseconds().toString().padStart(3, '0')
  systemLogs.value.push({ time, msg })
  if (systemLogs.value.length > 200) {
    systemLogs.value.shift()
  }
}

const updateStatus = (status) => {
  currentStatus.value = status
  if (status === 'completed' && !reportHtml.value) loadReportData()
}

// --- Layout Methods ---
const toggleMaximize = (target) => {
  if (viewMode.value === target) {
    viewMode.value = 'split'
  } else {
    viewMode.value = target
  }
}

// --- Data Logic ---
const loadReportData = async () => {
  const token = ++loadSequence
  try {
    addLog(`Loading report data: ${currentReportId.value}`)

    // Get report info to obtain simulation_id
    const reportRes = await getReport(currentReportId.value)
    if (reportRes.success && reportRes.data) {
      const reportData = reportRes.data
      if (token !== loadSequence) return
      const complete = reportData.status === "completed"
      if (complete) currentStatus.value = "completed"
      simulationId.value = reportData.simulation_id
      
      if (simulationId.value) {
        // Get simulation info
        const simRes = await getSimulation(simulationId.value).catch(() => null)
        if (token !== loadSequence) return
        if (simRes?.success && simRes.data) {
          const simData = simRes.data
          
          // Get project info
          if (simData.project_id) {
            evidenceProjectId.value = simData.project_id
            const projRes = await getProject(simData.project_id).catch(() => null)
            if (token !== loadSequence) return
            if (projRes?.success && projRes.data) {
              projectData.value = projRes.data
              addLog(`Project loaded successfully: ${projRes.data.project_id}`)

              // Get graph data
              if (projRes.data.graph_id) {
                loadGraph(projRes.data.graph_id)
              }
            }
          }
        }
      }
      if (complete && reportData.markdown_content) {
        const [images, run] = await Promise.all([
          readLayoutEvidence(evidenceProjectId.value),
          simulationId.value ? getRunStatus(simulationId.value).then(r=>r.data).catch(()=>null) : null
        ])
        const payload = {title:reportData.outline?.title || 'MiroFish 結案報告',
          summary:reportData.outline?.summary || '', markdown:reportData.markdown_content,
          images, run:run || {}, imageProject:imageProject.value,
          completedAt:reportData.completed_at, reportId:currentReportId.value}
        const doc = await prepareLayoutReport(payload)
        if(token!==loadSequence)return
        reportFilenameTitle.value = reportData.outline?.title || projectData.value?.name || ''
        reportFilenameDate.value = reportData.completed_at || ''
        reportPayload.value = payload
        reportHtml.value = doc
        showFinished.value = true
      }
    } else {
      addLog(`Failed to get report info: ${reportRes.error || 'Unknown error'}`)
    }
  } catch (err) {
    addLog(`Loading exception: ${err.message}`)
  }
}

const loadGraph = async (graphId) => {
  graphLoading.value = true

  try {
    const res = await getGraphData(graphId)
    if (res.success) {
      graphData.value = res.data
      addLog('Graph data loaded successfully')
    }
  } catch (err) {
    addLog(`Graph loading failed: ${err.message}`)
  } finally {
    graphLoading.value = false
  }
}

const refreshGraph = () => {
  if (projectData.value?.graph_id) {
    loadGraph(projectData.value.graph_id)
  }
}

// Watch route params
watch(() => route.params.reportId, (newId) => {
  if (newId && newId !== currentReportId.value) {
    currentReportId.value = newId
    evidenceProjectId.value = null
    projectData.value = null
    simulationId.value = null
    reportHtml.value = ''
    reportFilenameTitle.value = ''
    reportFilenameDate.value = ''
    reportPayload.value = null
    downloadError.value = ''
    showFinished.value = false
    currentStatus.value = 'processing'
    loadReportData()
  }
}, { immediate: true })

onMounted(() => {
  addLog('ReportView initialized')
  loadReportData()
  service.get('/api/report/archive-policy').then(r=>{archivePaused.value=r.data?.automatically_archiving===false}).catch(()=>{})
})
</script>

<style scoped>
.finished-reader{flex:1;min-height:0;display:flex;flex-direction:column;background:#fff}
.reader-toolbar{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:8px;padding:9px clamp(12px,3vw,28px);border-bottom:1px solid #dce7ef}
.reader-toolbar button{border:1px solid #a5b9c9;background:#fff;color:#183952;border-radius:8px;padding:8px 12px;font:600 14px system-ui;cursor:pointer}
.download-format{display:flex;align-items:center;gap:6px;color:#264457;font:600 14px system-ui}
.download-format select{color:#183952;background:#fff;border:1px solid #a5b9c9;border-radius:8px;padding:7px;font:14px system-ui;max-width:210px}
.archive-pause{background:#edf4f8;color:#264457;margin:0;padding:8px 14px;font:14px/1.55 system-ui}
.download-error{padding:0 15px;color:#862e1f;font:14px/1.5 system-ui}
.reader-toolbar button:disabled{opacity:.56;cursor:wait}
.reader-toolbar .primary-report{background:#214e69;color:white;border-color:#214e69}
.finished-reader iframe{width:100%;flex:1;border:0;display:block;min-height:0}
@media (max-width:560px){.header-center{position:static;transform:none}.app-header{gap:7px;padding:0 8px}.workflow-step,.step-divider{display:none}.switch-btn{font-size:14px;padding:4px 5px}.header-left .brand{font-size:14px}}

.main-view {
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: #FFF;
  overflow: hidden;
  font-family: 'Space Grotesk', 'Noto Sans TC', system-ui, sans-serif;
}

/* Header */
.app-header {
  height: 60px;
  border-bottom: 1px solid #EAEAEA;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 24px;
  background: #FFF;
  z-index: 100;
  position: relative;
}

.header-center {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
}

.brand {
  font-family: 'JetBrains Mono', monospace;
  font-weight: 800;
  font-size: 18px;
  letter-spacing: 1px;
  cursor: pointer;
}

.view-switcher {
  display: flex;
  background: #F5F5F5;
  padding: 4px;
  border-radius: 6px;
  gap: 4px;
}

.switch-btn {
  border: none;
  background: transparent;
  padding: 6px 16px;
  font-size: 12px;
  font-weight: 600;
  color: #666;
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.2s;
}

.switch-btn.active {
  background: #FFF;
  color: #000;
  box-shadow: 0 2px 4px rgba(0,0,0,0.05);
}

.header-right {
  display: flex;
  align-items: center;
  gap: 16px;
}

.workflow-step {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
}

.step-num {
  font-family: 'JetBrains Mono', monospace;
  font-weight: 700;
  color: #999;
}

.step-name {
  font-weight: 700;
  color: #000;
}

.step-divider {
  width: 1px;
  height: 14px;
  background-color: #E0E0E0;
}

.status-indicator {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #666;
  font-weight: 500;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #CCC;
}

.status-indicator.processing .dot { background: #FF9800; animation: pulse 1s infinite; }
.status-indicator.completed .dot { background: #4CAF50; }
.status-indicator.error .dot { background: #F44336; }

@keyframes pulse { 50% { opacity: 0.5; } }

/* Content */
.content-area {
  flex: 1;
  display: flex;
  position: relative;
  overflow: hidden;
}

.panel-wrapper {
  height: 100%;
  overflow: hidden;
  transition: width 0.4s cubic-bezier(0.25, 0.8, 0.25, 1), opacity 0.3s ease, transform 0.3s ease;
  will-change: width, opacity, transform;
}

.panel-wrapper.left {
  border-right: 1px solid #EAEAEA;
}
</style>
