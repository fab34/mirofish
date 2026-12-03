// A display model, not eye tracking or a probability estimate.
const palette = [[35,75,190],[16,134,255],[14,220,226],[94,235,99],[255,232,47],[255,126,31],[244,31,48]]
export const validPoint = p => p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x>=0 && p.x<=100 && p.y>=0 && p.y<=100 && ['attention','friction'].includes(p.kind)
const hasExtent = p => Number.isFinite(p.width) && Number.isFinite(p.height) && p.width>=3 && p.width<=100 && p.height>=3 && p.height<=100
export function heatData(points, width=320, height=180) {
  const regions = points.filter(p=>validPoint(p) && p.kind==='attention').map(p=>({
    x:p.x,y:p.y,sx:hasExtent(p)?p.width*.38:7,sy:hasExtent(p)?p.height*.38:7,
    w:({high:1,medium:.72,low:.46})[p.strength] || .80
  }))
  if (!regions.length) return null
  const pixels = new Uint8ClampedArray(width*height*4)
  for(let y=0;y<height;y++) for(let x=0;x<width;x++){
    let strongest=0, rest=0
    for(const p of regions){
      const a=p.w*Math.exp(-.5*(((x/(width-1)*100-p.x)/p.sx)**2+((y/(height-1)*100-p.y)/p.sy)**2))
      if(a>strongest){rest+=strongest;strongest=a}else rest+=a
    }
    const value=Math.min(1,strongest+rest*.34)
    const t=Math.pow(value,.72)*6, j=Math.min(5,Math.floor(t)), f=t-j, n=(y*width+x)*4
    for(let k=0;k<3;k++) pixels[n+k]=palette[j][k]+(palette[j+1][k]-palette[j][k])*f
    pixels[n+3]=85+value*102
  }
  return {pixels,width,height,schematic:points.some(p=>validPoint(p)&&p.kind==='attention'&&(!hasExtent(p)||!p.strength))}
}
export function heatImage(points, ratio=16/9) {
  const result=heatData(points,320,Math.max(64,Math.min(480,Math.round(320/(ratio || 16/9)))))
  if(!result)return null
  const canvas=document.createElement('canvas')
  canvas.width=result.width;canvas.height=result.height
  const context=canvas.getContext('2d'), frame=context.createImageData(result.width,result.height)
  frame.data.set(result.pixels);context.putImageData(frame,0,0)
  return {src:canvas.toDataURL('image/png'),schematic:result.schematic}
}
