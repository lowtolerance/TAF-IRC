import {createDocument} from './vendor/src/ui/document.js'

// One source position per channel. Cache only the visible channel's
// formatted history and retain the original strings for the IRC client.
export function createScrollback(){
  const positions=new WeakMap()
  let active,layout,version,rows=[],cache=new Map()
  return (tab,width,height,encoding='utf8')=>{
    const size=width+'/'+encoding
    if(active!==tab||layout!==size||version!==tab.serial){
      const reuse=active===tab&&layout===size
      const next=new Map()
      rows=[]
      const base=tab.serial-tab.lines.length
      tab.lines.forEach((text,index)=>{
        const id=String(base+index)
        let lines=reuse&&cache.get(id)
        if(!lines){
          // An IRC log entry is at most 1030 code units. The smallest
          // supported message area is 38 cells, so a page holds it all.
          lines=createDocument([{id,text}]).viewport({
            width,height:120,profile:{encoding,width:'grapheme'}
          }).lines
        }
        next.set(id,lines)
        rows.push(...lines)
      })
      cache=next
      active=tab
      layout=size
      version=tab.serial
    }
    const end=Math.max(0,rows.length-height)
    const saved=positions.get(tab)
    let top=end-Math.max(0,tab.scroll)
    if(tab.scroll>0&&saved){
      // If the original entry was evicted, resume at the oldest survivor.
      let anchor=0
      for(let i=0;i<rows.length;i++){
        const row=rows[i]
        if(row.id===saved.id&&row.offset<=saved.offset)anchor=i
      }
      top=anchor+saved.scroll-tab.scroll
    }
    top=Math.min(end,Math.max(0,top))
    tab.scroll=end-top
    if(tab.scroll){
      const {id,offset}=rows[top]
      positions.set(tab,{id,offset,scroll:tab.scroll})
    }else positions.delete(tab)
    return rows.slice(top,top+height).map(row=>row.text)
  }
}
