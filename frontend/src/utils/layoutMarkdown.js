export function buildMarkdownCloseout({title,markdown,summary,images=[],run={},imageProject=false}) {
  const clean=value=>String(value??'').replace(/[\r\n]+/g,' ').trim()
  const body=String(markdown||'').trim()
  let text = /^#\s/m.test(body) ? body : ('# '+clean(title||'MiroFish 結案報告')+'\n\n'+(summary?'> '+clean(summary)+'\n\n':'')+body)
  const metrics=[]
  if(Number.isInteger(run.current_round)&&Number.isInteger(run.total_rounds)&&run.total_rounds>0)metrics.push('完成回合：'+run.current_round+'／'+run.total_rounds)
  if(Number.isInteger(run.total_actions_count))metrics.push('已記錄模擬動作：'+run.total_actions_count)
  if(metrics.length)text+='\n\n## 模擬規模\n\n'+metrics.map(x=>'- '+x).join('\n')
  if(images.length||imageProject) {
    text+='\n\n## 圖像證據的文字摘錄\n\nMarkdown 保留熱區判斷與理由；原圖及連續熱力圖請見 HTML 或 PDF 版本。\n'
    if(!images.length)text+='\n本次在這個瀏覽器找不到原圖，不補造圖像。\n'
    images.forEach((item,i)=>{
      text+='\n### 圖 '+(i+1)+'｜'+clean(item.label)+'\n'
      const points=(item.hotspots||[]).filter(p=>p&&['attention','friction'].includes(p.kind)&&typeof p.label==='string')
      if(!points.length)text+='\n沒有已記錄的熱點。\n'
      for(const p of points)text+='\n- **'+(p.kind==='attention'?'可能先看到':'易漏看或誤讀')+'｜'+clean(p.label)+'**：'+clean(p.reason)
    })
  }
  return text+'\n'
}
