import assert from 'node:assert/strict'
import { test } from 'node:test'
import { heatData } from '../src/utils/attentionHeatmap.js'
import { buildLayoutReportDocument, reportTextHtml, layoutReportFilename } from '../src/utils/layoutReport.js'
const point={kind:'attention',x:50,y:50,width:70,height:20,strength:'high'}
test('wide attention region becomes a continuous elongated field',()=>{
  const d=heatData([point],101,101)
  const alpha=(x,y)=>d.pixels[(y*101+x)*4+3]
  assert.ok(alpha(50,50)>alpha(65,50))
  assert.ok(alpha(70,50)>alpha(50,70))
  assert.ok(alpha(65,50)>alpha(88,50))
  assert.equal(d.schematic,false)
})
test('friction never generates a heat field; legacy points are labelled schematic',()=>{
  assert.equal(heatData([{...point,kind:'friction'}]),null)
  assert.equal(heatData([{x:50,y:50,kind:'attention'}]).schematic,true)
})
test('section order and missing assets are honest',()=>{
  const doc=buildLayoutReportDocument({title:'測試',markdown:'# 測試\n\n## 決策摘要\n先核對\n\n## 改版優先順序\n避免亂改', imageProject:true})
  assert.ok(doc.indexOf('<section id="finding-1"')<doc.indexOf('<section id="visual-evidence"'))
  assert.match(doc,/未能附上原圖/)
  assert.doesNotMatch(doc,/class="overlay"/)
})
test('keeps tables, lists and attributed quotes without executing HTML',()=>{
  const html=reportTextHtml('|欄A|欄B|\n|---|---|\n|甲|乙|\n\n- 項目\n> 引文\n<script>alert(1)</script>')
  assert.match(html,/<table>/);assert.match(html,/<ul>/);assert.match(html,/<blockquote>/)
  assert.doesNotMatch(html,/<script>/)
})

test('filenames start with the report title and preserve Taiwan Chinese safely',()=>{
  assert.equal(layoutReportFilename('台北車站 K 區地貼試讀','2026-12-03T10:00:00'), '台北車站 K 區地貼試讀_MiroFish 結案報告_2026-12-03.html')
  assert.equal(layoutReportFilename(' A/B：版面？ '),'A B：版面？_MiroFish 結案報告.html')
  assert.equal(layoutReportFilename('...'),'未命名調研_MiroFish 結案報告.html')
  assert.ok(layoutReportFilename('字'.repeat(200)).length<90)
})
