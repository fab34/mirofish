// Minimal self-contained PDF export. Browser canvas supplies installed CJK fonts;
// each page is embedded as JPEG. No network, third-party service or user upload.
const W = 595.28
const H = 841.89
const M = 46
const SCALE = 2.35
const MAX_PAGES = 60
const FONT = 'system-ui, "PingFang TC", "Microsoft JhengHei", sans-serif'
const A4 = '0 0 595.28 841.89'
const enc = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null
const raster = x => /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(x || '')
const units = new Intl.Segmenter('zh-Hant',{granularity:'grapheme'})
function decode(src) {
  return Uint8Array.from(atob(src.slice(src.indexOf(',')+1)), c=>c.charCodeAt(0))
}
export function makeImagePdf(pages, width, height) {
  if (!pages.length) throw Error('沒有可輸出的頁面')
  const parts = [], offsets = [0]
  let position = 0
  function add(item) {
    const bytes = typeof item === 'string' ? enc.encode(item) : item
    parts.push(bytes); position+=bytes.byteLength
  }
  function object(id, ...chunks) {
    offsets[id]=position
    add(id+' 0 obj\n');chunks.forEach(add);add('\nendobj\n')
  }
  add('%PDF-1.4\n')
  object(1,'<< /Type /Catalog /Pages 2 0 R >>')
  const refs=pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')
  object(2,'<< /Type /Pages /Count '+pages.length+' /Kids [ '+refs+' ] >>')
  for (let i=0;i<pages.length;i++) {
    const pageId=3+i*3, textId=pageId+1, imageId=pageId+2
    object(pageId,'<< /Type /Page /Parent 2 0 R /MediaBox ['+A4+'] /Resources << /XObject << /Im0 '+imageId+' 0 R >> >> /Contents '+textId+' 0 R >>')
    const stream='q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n'
    object(textId,'<< /Length '+enc.encode(stream).byteLength+' >>\nstream\n'+stream+'endstream')
    const data=pages[i]
    object(imageId,'<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+data.length+' >>\nstream\n',data,'\nendstream')
  }
  const xref=position
  add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n')
  offsets.slice(1).forEach(o=>add(String(o).padStart(10,'0')+' 00000 n \n'))
  add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n')
  return new Blob(parts,{type:'application/pdf'})
}
const ink='#182e41',muted='#415769',line='#dbe5ec',accent='#215777'
function load(src) {
  if(!raster(src)) return Promise.resolve(null)
  return new Promise(resolve=>{
    const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>resolve(null);img.src=src
  })
}
export async function renderReportPdf(html) {
  const doc=new DOMParser().parseFromString(html,'text/html')
  const main=doc.querySelector('main')
  if(!main)throw Error('找不到可輸出的正文')
  const canvas=document.createElement('canvas')
  canvas.width=Math.ceil(W*SCALE);canvas.height=Math.ceil(H*SCALE)
  const ctx=canvas.getContext('2d',{alpha:false})
  if(!ctx)throw Error('此瀏覽器無法產製 PDF')
  ctx.scale(canvas.width/W,canvas.height/H)
  ctx.textBaseline='top'
  const pages=[]
  const title=doc.querySelector('h1')?.textContent?.trim()||'MiroFish 結案報告'
  let y=M
  const begin=()=>{
    ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);y=M
  }
  function font(size,weight=400,color=ink) {ctx.font=weight+' '+size+'px '+FONT;ctx.fillStyle=color}
  function lineAt(x1,y1,x2,y2,color=line) {
    ctx.strokeStyle=color;ctx.lineWidth=.8;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke()
  }
  function finish() {
    if(pages.length>=MAX_PAGES)throw Error('PDF 頁數超過上限，請下載完整 HTML')
    lineAt(M,H-35,W-M,H-35)
    font(9,400,muted)
    ctx.fillText('MiroFish｜結案報告',M,H-26)
    ctx.textAlign='right';ctx.fillText('第 '+(pages.length+1)+' 頁',W-M,H-26);ctx.textAlign='left'
    pages.push(decode(canvas.toDataURL('image/jpeg',.94)))
  }
  function room(h) {if(y+h>H-M-7 && y>M){finish();begin()}}
  function wrap(content,w) {
    const out=[]
    for(const part of String(content||'').split(/\n/)){
      let row=''
      for(const {segment} of units.segment(part)){
        if(row && ctx.measureText(row+segment).width>w){
          // Closing CJK punctuation should not become a one-character next line.
          if(/^[，。；！？、：、）】」』》]/u.test(segment)){
            const previous=[...units.segment(row.trimEnd())].map(v=>v.segment)
            const last=previous.pop() || ''
            if(previous.length){out.push(previous.join('').trimEnd());row=last+segment}
            else row+=segment
          }else{out.push(row.trimEnd());row=segment.trimStart()}
        } else row+=segment
      }
      out.push(row.trimEnd())
    }
    return out
  }
  function words(content,{size=11.6,weight=400,color=ink,indent=0,gap=6,keep=0}={}) {
    if(!String(content||'').trim())return
    font(size,weight,color)
    const lh=size*1.45, rows=wrap(String(content).trim(),W-2*M-indent)
    if(keep)room(Math.min(80,lh*rows.length+keep))
    rows.forEach(row=>{
      room(lh);font(size,weight,color)
      ctx.fillText(row,M+indent,y,W-2*M-indent);y+=lh
    });y+=gap
  }
  async function drawPair(node) {
    const figures=[...node.querySelectorAll(':scope > figure')]
    const images=await Promise.all(figures.map(async f=>{
      const primary=await load(f.querySelector('img:not(.overlay)')?.getAttribute('src'))
      const overlay=await load(f.querySelector('img.overlay')?.getAttribute('src'))
      return {primary,overlay,caption:f.querySelector('figcaption')?.textContent||'',hasScale:!!f.querySelector('.scale')}
    }))
    if(!images.some(x=>x.primary)){
      words('本頁沒有可嵌入的原圖或熱力圖。',{color:muted});return
    }
    const gap=14, col=(W-2*M-gap*(images.length-1))/images.length
    const sizes=images.map(({primary})=>{
      if(!primary)return {width:0,height:0}
      const rate=Math.min(col/primary.width,205/primary.height)
      return {width:primary.width*rate,height:primary.height*rate}
    })
    const imgHeight=Math.max(...sizes.map(s=>s.height))
    room(imgHeight+59)
    for(const [i,image] of images.entries()){
      const x=M+i*(col+gap), sz=sizes[i]
      if(image.primary) {
        ctx.drawImage(image.primary,x+(col-sz.width)/2,y,sz.width,sz.height)
        if(image.overlay)ctx.drawImage(image.overlay,x+(col-sz.width)/2,y,sz.width,sz.height)
      }
      font(9.4,650,muted)
      wrap(image.caption,col).slice(0,2).forEach((t,n)=>ctx.fillText(t,x,y+imgHeight+6+n*14,col))
      if(image.hasScale) {
        const ty=y+imgHeight+37
        const gradient=ctx.createLinearGradient(x,0,x+col,0)
        ;['#234bbe','#1086ff','#0edce2','#5eeb63','#ffe82f','#ff7e1f','#f41f30'].forEach((c,j)=>gradient.addColorStop(j/6,c))
        ctx.fillStyle=gradient;ctx.fillRect(x,ty,col,7)
        font(8.6,400,muted);ctx.fillText('較少可辨識焦點',x,ty+10)
        ctx.textAlign='right';ctx.fillText('較強的注意力焦點',x+col,ty+10);ctx.textAlign='left'
      }
    }
    y+=imgHeight+59
  }
  function table(node) {
    const headers=[...node.querySelectorAll('th')].map(x=>x.textContent.trim())
    if(!headers.length)return
    const rows=[...node.querySelectorAll('tbody tr')].map(row=>[...row.querySelectorAll('td')].map(x=>x.textContent.trim()))
    const width=W-2*M, col=width/headers.length
    const letter=headers.length>4?9.3:10.7
    const hh=letter*1.43
    const wrapped=(cells,weight)=>{font(letter,weight);return headers.map((_,i)=>wrap(cells[i]||'',col-13))}
    const header=wrapped(headers,760)
    const headerHeight=Math.max(...header.map(x=>x.length))*hh+12
    const draw=(values,height,top,weight,fill)=>{
      if(fill){ctx.fillStyle=fill;ctx.fillRect(M,top,width,height)}
      for(const [i,items] of values.entries()){
        if(i)lineAt(M+i*col,top,M+i*col,top+height)
        font(letter,weight)
        items.forEach((v,j)=>ctx.fillText(v,M+i*col+6,top+6+j*hh,col-12))
      }
      lineAt(M,top+height,W-M,top+height);y=top+height
    }
    room(headerHeight+hh+12)
    draw(header,headerHeight,y,760,'#edf4f8')
    for(const row of rows) {
      const contents=wrapped(row,400), totalLines=Math.max(...contents.map(x=>x.length))
      let start=0
      while(start<totalLines) {
        let fits=Math.floor((H-M-7-y-12)/hh)
        if(fits<1 || (fits<totalLines-start && fits<3)) {
          finish();begin();draw(header,headerHeight,y,760,'#edf4f8')
          fits=Math.floor((H-M-7-y-12)/hh)
        }
        const count=Math.min(fits,totalLines-start)
        draw(contents.map(x=>x.slice(start,start+count)),count*hh+12,y,400,null)
        start+=count
      }
    }
    y+=12
  }
  function readingText(node) {
    if(node.nodeType===3) return node.textContent
    if(node.tagName==='BR') return '\n'
    return [...node.childNodes].map(readingText).join('')
  }
  async function traverse(node) {
    const tag=node.tagName
    if(!tag)return
    if(node.classList.contains('pair')&&node.querySelector(':scope > figure'))return drawPair(node)
    if(tag==='TABLE'){table(node);return}
    if(tag==='H2'){room(55);lineAt(M,y,W-M,y);y+=13;words(node.textContent,{size:17,weight:760,keep:31,gap:10});return}
    if(tag==='H3'||tag==='H4'){words(node.textContent,{size:tag==='H3'?13.5:11.8,weight:740,keep:25,gap:6});return}
    if(tag==='P'||tag==='BLOCKQUOTE'){
      words(readingText(node),{indent:tag==='BLOCKQUOTE'?12:0,color:tag==='BLOCKQUOTE'?accent:ink});return
    }
    if(tag==='OL'||tag==='UL'){
      for(const [i,li] of [...node.children].entries()) {
        const marker=tag==='OL'?(i+1)+'．':'• '
        const label=li.querySelector(':scope > strong')
        if(label&&li.querySelector(':scope > p, :scope > small')){
          words(marker+label.textContent,{indent:9,weight:700,gap:2,keep:12})
          for(const child of [...li.childNodes])if(child!==label)words(readingText(child),{indent:18,gap:4,color:child.tagName==='SMALL'?muted:ink})
        } else words(marker+readingText(li).trim(),{indent:9,gap:5})
      }
      return
    }
    for(const child of [...node.children])await traverse(child)
  }
  begin()
  words('MIROFISH｜大眾視角・結案報告',{size:10,weight:730,color:accent,gap:12})
  words(title,{size:25,weight:800,gap:12,keep:25})
  const header=doc.querySelector('header')
  words(header?.querySelector('.lead')?.textContent,{size:12.5,color:muted})
  words(header?.querySelector('.disclaimer')?.textContent,{size:10.8,color:accent})
  const counts=[...doc.querySelectorAll('header .metrics div')].map(div=>div.querySelector('dt')?.textContent+'：'+div.querySelector('dd')?.textContent)
  if(counts.length)words(counts.join('　｜　'),{size:10.3,weight:680,color:muted,gap:15})
  await traverse(main)
  finish()
  return makeImagePdf(pages,canvas.width,canvas.height)
}
