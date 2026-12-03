import assert from 'node:assert/strict'
import {test} from 'node:test'
import {layoutReportFilename,buildLayoutReportDocument} from '../src/utils/layoutReport.js'
import {buildMarkdownCloseout} from '../src/utils/layoutMarkdown.js'
import {makeImagePdf} from '../src/utils/layoutPrintPdf.js'
test('the same report title is used for all three file types',()=>{
  for(const ext of ['html','md','pdf'])
    assert.equal(layoutReportFilename('K 區地貼試讀','2026-12-03',ext),'K 區地貼試讀_MiroFish 結案報告_2026-12-03.'+ext)
})
test('legacy document retains one title, meaningful subheadings and rendered quote',()=>{
  const title='台北車站地貼試讀'
  const body='# 台北車站地貼試讀\n\n> 合成案例摘要\n\n---\n\n## 優化發現\n\n**吸引力**：不同受眾對同一行文字有不同閱讀結果，應分開檢視。\n\n> 這是引文。'
  const html=buildLayoutReportDocument({title,summary:'合成案例摘要',markdown:body})
  assert.equal((html.match(/<h1>/g)||[]).length,1)
  assert.match(html,/<h3 class="section-subtitle">吸引力<\/h3>/)
  assert.match(html,/<blockquote>這是引文。<\/blockquote>/)
  assert.doesNotMatch(html,/<p>---<\/p>/)
})
test('Markdown keeps report text and visual reasons without binary data',()=>{
  const md=buildMarkdownCloseout({title:'地貼',markdown:'## 決策摘要\n暫緩送印',images:[{label:'原稿.png',hotspots:[{kind:'friction',label:'日期',reason:'字太小'}]}]})
  assert.match(md,/^# 地貼/);assert.match(md,/暫緩送印/);assert.match(md,/易漏看或誤讀｜日期/);assert.match(md,/字太小/);assert.doesNotMatch(md,/data:image/)
})
test('PDF output has catalog, individual pages and working byte offsets',async()=>{
  const blob=makeImagePdf([new Uint8Array([255,216,255,217]),new Uint8Array([255,216,255,217])],120,160)
  const bytes=new Uint8Array(await blob.arrayBuffer())
  const text=new TextDecoder('latin1').decode(bytes)
  assert.equal(blob.type,'application/pdf');assert.match(text,/^%PDF-1.4/);assert.match(text,/\/Count 2/)
  const xref=Number(text.match(/startxref\n(\d+)/)[1])
  assert.match(text.slice(xref),/^xref/);assert.match(text,/%%EOF\n$/)
})
