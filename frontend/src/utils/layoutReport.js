import {heatImage,validPoint} from './attentionHeatmap.js'
export const escapeHtml = v => String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const e=escapeHtml
const inline = x => e(x).replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>')
export function reportTextHtml(markdown) {
  const out=[]; const lines=String(markdown||'').split(/\r?\n/)
  const list=/^\s*(?:(\d+)[.)]|[-+*])\s+(.+)$/
  const row = x => x.trim().replace(/^\||\|$/g,'').split('|').map(c=>c.trim())
  const sep = x => /^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*(?::?-{3,}:?\s*)?$/.test(x||'')
  for(let i=0;i<lines.length;i++){
    const x=lines[i].trim()
    if(!x||/^[-*_]{3,}$/.test(x))continue
    if(x.includes('|')&&sep(lines[i+1])) { const cells=row(x);i++;const items=[]
      while(lines[i+1]?.trim().includes('|'))items.push(row(lines[++i]))
      out.push('<div class="table-wrap" tabindex="0"><table><thead><tr>'+cells.map(c=>'<th scope="col">'+inline(c)+'</th>').join('')+'</tr></thead><tbody>'+items.map(r=>'<tr>'+cells.map((_,k)=>'<td>'+inline(r[k]||'')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>');continue }
    const m=x.match(list)
    if(m){const tag=m[1]?'ol':'ul'; const entries=[m[2]]
      while(lines[i+1]?.match(list)&&Boolean(lines[i+1].match(list)[1])===Boolean(m[1]))entries.push(lines[++i].match(list)[2])
      out.push('<'+tag+'>'+entries.map(v=>'<li>'+inline(v)+'</li>').join('')+'</'+tag+'>');continue }
    if(x.startsWith('>')){const q=[x.replace(/^>\s*/,'')];while(lines[i+1]?.trim().startsWith('>'))q.push(lines[++i].trim().replace(/^>\s*/,''));out.push('<blockquote>'+q.map(inline).join('<br>')+'</blockquote>');continue}
    const h=x.match(/^#{1,6}\s+(.*)$/)
    if(h){out.push('<h3 class="section-subtitle">'+inline(h[1])+'</h3>');continue}
    const plainSub=x.match(/^\*\*([^*]{2,38})\*\*$/)
    if(plainSub){out.push('<h3 class="section-subtitle">'+inline(plainSub[1])+'</h3>');continue}
    // Older reports often wrote short labels as inline prose rather than headings.
    const labeled=x.match(/^\*\*([^*]{2,27})\*\*[：:]\s*(.{12,})$/) ||
      x.match(/^([\p{Script=Han}0-9、／與及 ]{2,13})[：:]\s*(.{14,})$/u)
    if(labeled){out.push('<div class="research-block"><h3 class="section-subtitle">'+inline(labeled[1])+'</h3><p>'+inline(labeled[2])+'</p></div>');continue}
    out.push('<p>'+inline(x)+'</p>')
  }
  return out.join('')
}
function sectionsOf(markdown, title, summary) {
  const sections=[]
  let current=null
  for(const line of String(markdown||'').split(/\r?\n/)){
    const h=line.match(/^#{1,2}\s+(.+?)\s*$/)
    if(h){if(h[1].trim()===String(title).trim()||/^# [^#]/.test(line))continue
      current={title:h[1],lines:[]};sections.push(current);continue}
    if(!current&&line.trim()&&!/^---$/.test(line.trim())&&line.trim().replace(/^>\s*/,'')!==summary){
      current={title:'報告正文',lines:[]};sections.push(current)}
    if(current&&line.trim().replace(/^>\s*/,'')!==summary)current.lines.push(line)
  }
  return sections.filter(s=>s.lines.some(v=>v.trim()&&!/^---$/.test(v.trim())))
}
function asData(blob) {
  return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob)})
}
function dimensions(blob) {
  return new Promise((resolve,reject)=>{const url=URL.createObjectURL(blob),img=new Image();img.onload=()=>{URL.revokeObjectURL(url);resolve(img.naturalWidth/img.naturalHeight)};img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('image unreadable'))};img.src=url})
}
const raster = v => typeof v==='string'&&/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v)
export function evidenceHtml(label, src, hotspots, index, previewSrc=src, heat=null) {
  if(!raster(src)||!raster(previewSrc)|| (heat&&!raster(heat.src))) throw Error('invalid evidence image')
  const points=(hotspots||[]).filter(validPoint)
  const list=kind=>points.map((p,i)=>({p,i})).filter(({p})=>p.kind===kind).map(({p,i})=>'<li id="figure-'+index+'-'+(i+1)+'"><strong>圖 '+index+'・'+(i+1)+'｜'+e(p.label)+'</strong><p>'+e(p.reason)+'</p><small>'+ (p.corrected?'位置經操作者校正':'位置為 AI 推估')+'</small></li>').join('')
  return '<article class="figure-card"><h3>圖 '+index+'｜'+e(label)+'</h3><div class="pair"><figure><img alt="圖 '+index+' 原圖" src="'+src+'"><figcaption>原圖</figcaption></figure><figure><div class="map"><img alt="圖 '+index+' 熱力圖底圖" src="'+previewSrc+'">'+(heat?'<img class="overlay" alt="連續注意力色階" src="'+heat.src+'">':'')+'</div><figcaption>'+(heat?'視覺注意力熱力圖 · AI 推估':'沒有足夠的注意力區域資料，不繪製熱力圖')+'</figcaption>'+(heat?'<div class="scale" aria-label="推估注意力，由藍至紅遞增"><div></div><span>較少可辨識焦點</span><span>較強的注意力焦點</span></div>':'')+'</figure></div>'+(heat?.schematic?'<p class="note">原資料只有位置或未提供強弱，色帶是示意擴散，不應解讀為量測。</p>':'')+'<div class="pair analysis"><div><h4>視線可能先落在哪裡？</h4>'+(list('attention')?'<ul>'+list('attention')+'</ul>':'<p>未記錄注意力區域。</p>')+'</div><div><h4>哪些訊息易漏看或誤讀？</h4>'+(list('friction')?'<ul>'+list('friction')+'</ul>':'<p>未記錄閱讀阻礙。</p>')+'</div></div></article>'
}
const css=`
:root{color-scheme:light;--ink:#172c3b;--muted:#415568;--line:#d7e2ec;--paper:#fff;--ice:#f2f6fa;--accent:#235776}
*{box-sizing:border-box}html{scroll-padding:18px}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.72 system-ui,"Noto Sans TC",sans-serif;overflow-wrap:anywhere}header,main,footer{max-width:1260px;margin:auto;padding:0 clamp(17px,4vw,54px)}header{padding-top:40px;padding-bottom:24px}header .eyebrow{letter-spacing:.12em;font-weight:750;color:var(--accent);margin:0 0 10px}h1{font-size:clamp(32px,5vw,55px);line-height:1.17;margin:0 0 14px;letter-spacing:-.033em}h2{font-size:clamp(23px,3vw,32px);line-height:1.28;margin:0 0 16px}h3{font-size:20px;margin:10px 0}h4{font-size:16px;margin:0 0 8px}p,ul,ol{margin:0 0 13px}small,.note,figcaption,.scale span,.eyebrow{font-size:14px}.note,small,figcaption{color:var(--muted)}.disclaimer{border-left:4px solid #45738d;background:var(--ice);padding:13px 16px;margin-top:18px;color:var(--ink)}section{margin:0 0 30px;padding:24px 0 6px;border-top:1px solid var(--line)}.lead{font-size:19px;color:var(--muted)}.metrics{display:flex;flex-wrap:wrap;gap:10px;margin:18px 0}.metrics div{min-width:125px;background:var(--ice);padding:8px 13px;border-radius:8px}.metrics dt{font-size:14px;color:var(--muted)}.metrics dd{font-weight:710;font-size:17px;margin:0}nav ol{display:flex;flex-wrap:wrap;gap:8px 25px;padding-left:0;list-style:none}a{color:#1b5675;text-underline-offset:3px}a:focus-visible,[tabindex]:focus-visible{outline:3px solid var(--accent);outline-offset:3px}:target{outline:2px solid #769eb4;outline-offset:6px}.pair{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:20px}.figure-card{border:1px solid var(--line);border-radius:14px;padding:clamp(10px,2.5vw,24px);margin:0 0 21px}figure{margin:0}img{width:100%;height:auto;display:block;border:1px solid var(--line)}.map{position:relative}.overlay{position:absolute;inset:0;width:100%;height:100%;border:0;pointer-events:none}figcaption{padding-top:5px}.scale{display:grid;grid-template-columns:1fr 1fr;gap:3px 6px;margin:7px 0 12px}.scale>div{grid-column:1/-1;height:10px;border-radius:10px;background:linear-gradient(90deg,#234bbe,#1086ff,#0edce2,#5eeb63,#ffe82f,#ff7e1f,#f41f30)}.scale span:last-child{text-align:right}.analysis{margin-top:16px}.analysis ul{padding-left:20px}.analysis li{margin-bottom:9px}.analysis li p{margin:2px 0}blockquote{background:var(--ice);border-left:4px solid #89a7ba;margin:12px 0 16px;padding:11px 16px}.table-wrap{overflow:auto;margin:12px 0 17px}table{border-collapse:collapse;width:100%;font-size:15px;text-align:left}th,td{padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}th{background:var(--ice)}footer{margin-bottom:26px;color:var(--muted);font-size:14px}

header { padding-top:clamp(28px,6vw,70px); padding-bottom:32px; }
h1 { max-width:23ch; color:#112b3c; font-size:clamp(34px,5.6vw,58px); font-weight:810; line-height:1.16; letter-spacing:-.025em; }
h2 { color:#153348; font-size:clamp(25px,3.5vw,32px); font-weight:780; margin-bottom:19px; }
h3,.section-subtitle { font-size:20px; font-weight:730; line-height:1.42; color:#1a3e52; }
h4 { font-size:17px; font-weight:700; color:#29495b; }
main>section>p, main>section>blockquote, main>section>ul, main>section>ol, .research-block { max-width:82ch; }
.section-subtitle { margin:19px 0 5px; }
.research-block { margin:14px 0 20px; }
.research-block p { margin-bottom:4px; }
.section-decision { background:#eff5f8; border:1px solid #cbdce7; border-left:5px solid #23607e; border-radius:8px; padding:20px clamp(15px,3vw,28px); }
.section-decision h2 { margin-bottom:13px; }.section-decision li { margin-bottom:8px; }
.lead { font-size:19px; line-height:1.65; max-width:63ch; }
blockquote { color:#405a6a; border-left-width:3px; font-size:15px; }
main>section { padding-top:31px; margin-bottom:38px; }
main>section.section-decision { padding-top:20px; }
@media(max-width:700px){.pair{grid-template-columns:1fr;gap:12px}header{padding-top:23px}.metrics{gap:5px}.metrics div{min-width:100px;flex:1}}@media print{body{font-size:16px}nav{display:none}section{margin-bottom:16px}h2,h3{break-after:avoid}figure,.metrics{break-inside:avoid}.overlay,.scale>div{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
`
export function buildLayoutReportDocument({title='MiroFish 結案報告',summary='',markdown,figures=[],run={},imageProject=false,sample=false,assetWarning='', completedAt='',reportId=''}) {
  const all=sectionsOf(markdown,title,summary)
  const scope=all.filter(x=>x.title==='資料範圍');const body=all.filter(x=>x.title!=='資料範圍')
  const analysis=body.map((s,i)=>({title:s.title,id:'finding-'+(i+1),html:reportTextHtml(s.lines.join('\n'))}))
  const split=analysis.findIndex(s=>/^(決策摘要|核心結論|主要結論)$/.test(s.title))
  const opener=split>=0?analysis.splice(split,1):[]
  const hasVisuals=imageProject||figures.length>0
  const visual=hasVisuals?[{id:'visual-evidence',title:'原圖 × 視覺熱力圖',html:'<p>注意力色帶只呈現 AI 對版面區域的相對推估；藍色不是無人注視，紅色也不是注視次數或百分比。閱讀阻礙另外列出，不等於低注意力。</p>'+(assetWarning?'<p class="disclaimer">'+e(assetWarning)+'</p>':'')+(figures.length?figures.join(''):'<p class="disclaimer">本次未能附上原圖與熱力圖。請從原上傳瀏覽器與保留期內開啟；文字結論仍可獨立下載，不補造圖像。</p>')}]:[]
  const limits={id:'scope',title:'資料來源、方法與限制',html:scope.map(x=>reportTextHtml(x.lines.join('\n'))).join('')+'<p>角色發文、留言與訪談屬 AI 模擬。它們適合拿來找改版假設，不能代替真人測試或代表母體。若原執行程序已結束，未完成的訪談不會算入證據。</p>'+(hasVisuals?'<p>圖像熱力圖與角色模擬是不同來源。連續色帶由 AI 判定的區域向外平滑繪製，不是眼動追蹤、注視時長或預測機率。</p>':'')}
  const chapters=[...opener,...visual,...analysis,limits]
  const metrics=[]
  if(Number.isInteger(run.current_round)&&Number.isInteger(run.total_rounds)&&run.total_rounds>0)metrics.push(['完成回合',run.current_round+' / '+run.total_rounds])
  if(Number.isInteger(run.total_actions_count)&&run.total_actions_count>=0)metrics.push(['已記錄模擬動作',run.total_actions_count])
  if(figures.length)metrics.push(['可核對的原圖',figures.length+' 張'])
  if(completedAt)metrics.push(['報告完成日期',String(completedAt).slice(0,10)])
  return '<!doctype html><html lang="zh-Hant-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'"><title>'+e(title)+'</title><style>'+css+'</style></head><body><header><p class="eyebrow">MIROFISH｜大眾視角 · 結案報告'+(sample?' · 合成驗收樣張':'')+'</p><h1>'+e(title)+'</h1>'+(summary?'<p class="lead">'+e(summary)+'</p>':'')+'<p class="disclaimer">AI 模擬與視覺推估，不是真人研究。建議先讀結論，再核對圖像、角色觀點及改版驗證。</p>'+(metrics.length?'<dl class="metrics">'+metrics.map(([k,v])=>'<div><dt>'+e(k)+'</dt><dd>'+e(v)+'</dd></div>').join('')+'</dl>':'')+'<nav aria-label="報告目錄"><ol>'+chapters.map(c=>'<li><a href="#'+c.id+'">'+e(c.title)+'</a></li>').join('')+'</ol></nav></header><main>'+chapters.map((c,i)=>'<section id="'+c.id+'"'+(c.title==='決策摘要'?' class="section-decision"':'')+'><h2>'+String(i+1).padStart(2,'0')+'　'+e(c.title)+'</h2>'+c.html+'</section>').join('')+'</main><footer>MIROFISH · 台灣繁體中文結案報告'+(reportId?' · '+e(reportId):'')+'</footer></body></html>'
}
export async function prepareLayoutReport({images=[],...options}) {
  const figures=[]
  let failed=0
  for(const [i,item] of images.entries()) {
    try{
      const preview=item.preview||item.original
      const [src,previewSrc,ratio]=await Promise.all([asData(item.original),asData(preview),dimensions(preview)])
      const heat=heatImage(item.hotspots||[],ratio)
      figures.push(evidenceHtml(item.label,src,item.hotspots||[],i+1,previewSrc,heat))
    } catch { failed++ }
  }
  return buildLayoutReportDocument({...options,figures,assetWarning:failed?'有 '+failed+' 張圖片無法讀取，未補造圖像；其餘圖文仍可查閱。':''})
}
export function layoutReportFilename(title, date='', format='html') {
  const cleaned=String(title || '').normalize('NFC')
    .replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g,' ')
    .replace(/\s+/g,' ').replace(/^[ .]+|[ .]+$/g,'')
  const safe=Array.from(cleaned).slice(0,56).join('').replace(/[ .]+$/,'') || '未命名調研'
  const day = /^\d{4}-\d{2}-\d{2}/.exec(String(date))?.[0]
  const extension = ['html','md','pdf'].includes(format) ? format : 'html'
  return safe + '_MiroFish 結案報告' + (day ? '_'+day : '') + '.' + extension
}
export function downloadReportBlob(blob,title,date,format) {
  const url=URL.createObjectURL(blob)
  const a=document.createElement('a');a.href=url;a.download=layoutReportFilename(title,date,format)
  a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)
}
export function downloadPreparedReport(html,title,date) {
  downloadReportBlob(new Blob([html],{type:'text/html;charset=utf-8'}),title,date,'html')
}
export async function downloadLayoutReport(options) {
  downloadPreparedReport(await prepareLayoutReport(options),options.title,options.completedAt)
}
