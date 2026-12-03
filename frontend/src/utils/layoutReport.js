export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c =>
    ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c])
}

export function reportTextHtml(markdown) {
  return String(markdown || '').split(/\r?\n\s*\r?\n/).map(block => {
    const lines = block.trim().split(/\r?\n/)
    return lines.map(line => {
      const heading = /^(#{1,6})\s+(.+)$/.exec(line)
      if (heading) {
        const level = Math.min(heading[1].length + 1, 6)
        return '<h'+level+'>'+escapeHtml(heading[2])+'</h'+level+'>'
      }
      const plain = escapeHtml(line).replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>')
      if (!plain) return ''
      return '<p>'+plain+'</p>'
    }).join('')
  }).join('')
}
function imageData(blob, label) {
  const mime = /^image\/(png|jpeg)$/.test(blob.type) ? blob.type : (/\.png$/i.test(label) ? 'image/png' : 'image/jpeg')
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(new Blob([blob], {type:mime}))
  })
}
function validatedPoint(point) {
  return Number.isFinite(point.x) && Number.isFinite(point.y) &&
    point.x >= 0 && point.x <= 100 && point.y >= 0 && point.y <= 100 &&
    ['attention','friction'].includes(point.kind)
}
export function evidenceHtml(label, src, hotspots, index, previewSrc = src) {
  if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(src)) throw Error('invalid evidence image')
  if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(previewSrc)) throw Error('invalid hotspot image')
  const points = hotspots.filter(validatedPoint)
  const esc = escapeHtml
  const marks = points.map((p,i) => '<a class="mark '+p.kind+'" href="#hotspot-'+index+'-'+(i+1)+'" aria-label="熱點 '+(i+1)+'：'+esc(p.label)+'" style="left:'+p.x+'%;top:'+p.y+'%">'+(i+1)+'</a>').join('')
  const legend = points.map((p,i) => '<li id="hotspot-'+index+'-'+(i+1)+'" class="'+p.kind+'"><strong>圖 '+index+'・'+(i+1)+'｜'+(p.kind==='attention'?'可能先看到':'易漏看／誤讀')+'：'+esc(p.label)+'</strong> '+esc(p.reason)+'<small>（左上起 '+p.x+'%、'+p.y+'%；'+(p.corrected?'位置經操作者校正':'AI 估計位置')+'）</small></li>').join('')
  const pic = '<img alt="圖 '+index+'：" src="'+src+'">'
  return '<article><h3>圖 '+index+'｜'+esc(label)+'</h3><div class="pair"><figure>'+pic+'<figcaption>原圖 · <a href="'+src+'" download="'+esc(label)+'">下載原檔</a></figcaption></figure><figure><div class="map">'+ '<img alt="圖 '+index+' 熱點底圖" src="'+previewSrc+'">'+marks+'</div><figcaption>閱讀熱點（AI 推估，非真人眼動）</figcaption></figure></div>'+(points.length?'<ol>'+legend+'</ol>':'<p>這張圖沒有已記錄的熱點，不補做推測。</p>')+'</article>'
}
export function buildLayoutReportDocument({ title, markdown, figures }) {
  return '<!doctype html><html lang="zh-Hant-TW"><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'">'+
    '<title>'+escapeHtml(title)+'</title><style>'+
    'body{margin:0 auto;padding:28px;max-width:1080px;font:16px/1.65 system-ui,sans-serif;background:#fff;color:#202932}h1,h2,h3{line-height:1.25}h2{border-top:1px solid #ccd1d8;padding-top:20px}small{font-size:14px}p{margin:.5em 0}article{margin:20px 0 36px;break-inside:avoid}.pair{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:20px}figure{margin:0}figcaption{margin-top:6px}img{width:100%;height:auto;display:block}.map{position:relative}.mark{position:absolute;transform:translate(-50%,-50%);color:#fff;border:2px solid #fff;background:#194e87;border-radius:50%;display:grid;place-items:center;min-width:25px;height:25px;font:bold 14px system-ui;box-shadow:0 0 0 4px #20578b70}.mark{text-decoration:none;isolation:isolate}.mark::before{content:"";position:absolute;inset:-13px;border-radius:50%;z-index:-1;pointer-events:none;background:radial-gradient(circle,#337abd8c,transparent 70%)}.mark.friction{background:#9f3b24;box-shadow:0 0 0 4px #95372370}.mark.friction::before{background:radial-gradient(circle,#e35f4da6,transparent 70%)}.mark:focus-visible,li:target{outline:2px solid #172c3b}li{margin:7px 0;padding:7px;background:#f4f7fb}li.friction{background:#fbf5f1}@media(max-width:650px){.pair{grid-template-columns:1fr}body{padding:16px}}@media print{body{padding:0}.mark{print-color-adjust:exact;-webkit-print-color-adjust:exact}}'+
    '</style><body><header><p>MIROFISH｜大眾視角・結案報告</p><h1>'+escapeHtml(title)+'</h1><p>AI 模擬結果，不代表真人研究。</p></header><main>'+reportTextHtml(markdown)+
    '<section><h2>附錄｜原圖與閱讀熱點</h2><p>藍點：可能先看到；紅點：易漏看或誤讀。熱點是模型推估，不是眼動測量。</p>'+figures.join('')+'</section></main></body></html>'
}

export async function downloadLayoutReport({ title, markdown, reportId, images }) {
  const figures = []
  for (let i=0;i<images.length;i++) {
    const item = images[i]
    figures.push(evidenceHtml(item.label, await imageData(item.original,item.label), item.hotspots, i+1, await imageData(item.preview || item.original,item.label)))
  }
  const html = buildLayoutReportDocument({ title, markdown, figures })
  const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}))
  try {
    const a=document.createElement('a')
    a.href=url
    a.download=(String(reportId || 'mirofish').replace(/[^a-z0-9_-]/gi,'') || 'mirofish')+'-結案報告.html'
    document.body.append(a)
    try { a.click() } finally { a.remove() }
  } finally { setTimeout(()=>URL.revokeObjectURL(url),30000) }
}
