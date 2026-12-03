import assert from 'node:assert/strict'
import test from 'node:test'
import { packLayoutEvidence, saveLayoutEvidence, readLayoutEvidence, clearLayoutEvidence } from '../src/store/layoutEvidence.js'
import { buildLayoutReportDocument, evidenceHtml } from '../src/utils/layoutReport.js'
const src = 'data:image/png;base64,YWJj'
test('original and annotated figure are distinct, points are normalized and safe', () => {
  const f=new File(['original'],'draft.png',{type:'image/png'})
  const v=new File(['compressed'],'draft.png',{type:'image/png'})
  const items=packLayoutEvidence([{file:v,originalFile:f}],[{hotspots:[
    {x:45,y:22,kind:'friction',label:'<script>bad</script>',reason:'文字太低',corrected:true},
    {x:130,y:3,kind:'attention',label:'outside'},
  ]}])
  assert.equal(items[0].original,f)
  assert.equal(items[0].preview,v)
  assert.equal(items[0].hotspots.length,1)
  const markup=evidenceHtml(items[0].label,src,items[0].hotspots,1)
  assert.match(markup,/下載原檔/)
  assert.match(markup,/left:45%;top:22%/)
  assert.match(markup,/非真人眼動/)
  assert.match(markup,/位置經操作者校正/)
  assert.doesNotMatch(markup,/<script>/)
  assert.throws(()=>evidenceHtml('other.png','javascript:alert(1)',[],1),/invalid evidence image/)
})
test('offline document safely includes report text and visual evidence', () => {
  const html=buildLayoutReportDocument({title:'<img src=x>',markdown:'## 第一章\n結論 **保留標題**\n\n<script>NO</script>',figures:[evidenceHtml('原圖.png',src,[],1)]})
  assert.match(html, /Content-Security-Policy/)
  assert.match(html, /<h3>第一章<\/h3>/)
  assert.match(html, /<strong>保留標題<\/strong>/)
  assert.match(html, /data:image\/png;base64,YWJj/)
  assert.match(html, /沒有已記錄的熱點/)
  assert.doesNotMatch(html, /<script>|<img src=x>/)
})
test('attachments are scoped to each project and can be cleared', async () => {
  const image={original:new Blob(['raw']),hotspots:[]}
  await saveLayoutEvidence('proj_alpha',[image])
  assert.deepEqual(await readLayoutEvidence('proj_alpha'),[image])
  assert.deepEqual(await readLayoutEvidence('proj_beta'),[])
  await clearLayoutEvidence('proj_alpha')
  assert.deepEqual(await readLayoutEvidence('proj_alpha'),[])
})
