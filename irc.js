import {Chat,channel} from './client.js'

const actions=['F1 Help','F2 Connect','F3 Join','F4 Message','F5 Close','F10 Quit']
const safe=s=>s.replace(/[^ -~]/gu,'?')
export async function irc(ui){
  const chat=new Chat(),p=ui.capabilities?.pointer===false?null:ui.openPointer?.()
  let error='',revision=0,layout='',rosterTop=0,previous
  try{
    while(true){
      const {cols:w,rows:h,screen:b}=ui
      const t=chat.active,s=t.server,tabs=chat.tabs,i=tabs.indexOf(t)
      const height=Math.max(1,h-5),left=20,right=channel(t.name)&&w>=78?16:0
      const start=Math.max(0,i-height+1),width=Math.max(1,w-left-right-2)
      const names=[...t.members.values()].sort()
      if(previous!==t)rosterTop=0
      previous=t
      rosterTop=Math.max(0,Math.min(rosterTop,names.length-height))
      const put=(x,y,value,len,fg=7,bg=0)=>b.put(x,y,safe(value).slice(0,len).padEnd(len),{fg,bg})
      const small=w<60||h<12
      b.clear()
      b.hideCursor()
      if(small)put(0,0,'Resize to 60x12 or F10 to quit',w)
      else{
        const id=s?tabs.filter(x=>x.server===s)[0].name:''
        const state=s?.ready?(s.socket.encrypted?'TLS':'PLAIN'):s?.socket?.destroyed?'OFFLINE':'CONNECTING'
        put(0,0,' TAF / IRC    '+(s?s.user+' @ '+id+'  '+state:'NETWORKS   /   F2 to connect'),w,0,14)
        put(0,1,' CHATS   '+(i+1)+'/'+tabs.length,left,15,4)
        put(left,1,' '+t.name+'   '+t.topic,w-left-right,15,4)
        if(right)put(w-right,1,' PEOPLE '+names.length,right,11,4)
        for(let y=0;y<height;y++){
          const item=tabs[start+y]
          const label=item?(item.unread?'+'+item.unread+' ':' ')+(item.server?tabs.filter(x=>x===x.server?.status).indexOf(item.server.status)+1+' ':'')+item.name:''
          put(0,y+2,label,left,item===t?0:item?.unread?14:15,item===t?11:1)
          if(right)put(w-right,y+2,' '+(names[rosterTop+y]||''),right,11,1)
        }
        const lines=[]
        for(const line of t.lines){
          const str=safe(line)
          for(let n=0;n<str.length;n+=width)lines.push(str.slice(n,n+width))
        }
        t.scroll=Math.max(0,Math.min(t.scroll,lines.length-height))
        const end=lines.length-t.scroll
        lines.slice(Math.max(0,end-height),end).forEach((l,y)=>put(left+1,y+2,l,width,l.includes(' <')?15:7))
        put(0,h-3,' '+(error||(t.scroll?'Scrollback +'+t.scroll+'   End returns to live':'Tab next   Shift-Tab previous   PgUp/PgDn history   Enter send')),w,error?14:11)
        const off=Math.max(0,t.cursor-w+5)
        put(0,h-2,' > '+t.draft.slice(off),w,15,4)
        put(3+t.cursor-off,h-2,t.draft[t.cursor]||' ',1,0,14)
        const step=Math.floor(w/6)
        actions.forEach((label,j)=>put(j*step,h-1,' '+label,step,0,j%2?7:11))
      }
      const next=[w,h,i,start,rosterTop,...tabs.map(x=>x.name),...names].join('\0')
      if(layout!==next){layout=next;revision++}
      if(p)p.flush(revision);else ui.flush()
      const refresh=Math.max(125,Math.ceil(1000/Math.max(2,ui.capabilities?.maxFPS ?? 8)))
      const e=p?await p.read(refresh):{key:await ui.key(refresh)}
      if(!e||(!e.key&&!e.action))continue
      let k=e.key?.name
      if(k==='f10')return
      if(small)continue
      try{
        if(e.action){
          if(e.action==='wheel'){
            const d=Math.sign(e.deltaRows)*3
            if(right&&e.col>=w-right)rosterTop+=d
            else t.scroll-=d
            continue
          }
          if(e.action!=='press'||e.button!==0)continue
          if(e.row===h-1)k=['f1','f2','f3','f4','f5','f10'][Math.floor(e.col/Math.floor(w/6))]
          else if(e.row>=2&&e.row<h-3){
            const y=e.row-2
            if(e.col<left&&tabs[start+y])chat.select(tabs[start+y])
            if(right&&e.col>=w-right&&names[rosterTop+y])chat.submit('/query '+names[rosterTop+y])
          }else if(e.row===h-2)t.cursor=Math.min(t.draft.length,Math.max(0,e.col-3+Math.max(0,t.cursor-w+5)))
        }
        error=''
        if(k==='f10')return
        if(k==='tab'||k==='backtab')chat.select(tabs[(i+(k==='tab'?1:-1)+tabs.length)%tabs.length])
        if(k==='f1')chat.help()
        if(k==='f5')chat.submit('/close')
        const prefix={f2:'/connect ',f3:'/join #',f4:'/msg '}[k]
        if(prefix){
          if(t.draft)throw Error('Finish your draft or press Esc to clear it')
          t.draft=prefix;t.cursor=prefix.length
        }
        if(k==='pageup')t.scroll+=height-1
        if(k==='pagedown')t.scroll-=height-1
        if(k==='escape'){t.cursor=t.scroll=0;t.draft=''}
        if(k==='home')t.cursor=0
        if(k==='end'){t.cursor=t.draft.length;t.scroll=0}
        if(k==='left'&&t.cursor)t.cursor--
        if(k==='right'&&t.cursor<t.draft.length)t.cursor++
        if(k==='backspace'&&t.cursor){
          t.draft=t.draft.slice(0,t.cursor-1)+t.draft.slice(t.cursor)
          t.cursor--
        }
        if(k==='delete')t.draft=t.draft.slice(0,t.cursor)+t.draft.slice(t.cursor+1)
        if(k==='char'&&/^[ -~]$/.test(e.key.ch)&&t.draft.length<510){
          t.draft=t.draft.slice(0,t.cursor)+e.key.ch+t.draft.slice(t.cursor)
          t.cursor++
        }
        if(k==='enter'&&t.draft.trim()){
          if(chat.submit(t.draft.trim())===true)return
          t.draft='';t.cursor=t.scroll=0
        }
      }catch(err){error=err.message}
    }
  }finally{chat.close();p?.close()}
}
