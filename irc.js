import {styleBars} from './chrome.js'
import {createScrollback,MessageSearch} from './scrollback.js'
import {Chat,channel} from './client.js'

const actions=['F1 Help','F2 Connect','F3 Join','F4 Message','F5 Close','F6 Unread','F7 Find','F10 Quit']
const compact=['F1 Help','F2 Net','F3 Join','F4 Msg','F5 Exit','F6 Next','F7 Find','F10 End']
const findActions=['Up / Enter  Older','Down  Newer','Esc  Done']
const safe=s=>s.replace(/[^ -~]/gu,'?')
export async function irc(ui){
  const scrollback=createScrollback()
  const chat=new Chat(),p=ui.capabilities?.pointer===false?null:ui.openPointer?.()
  let error='',revision=0,layout='',rosterTop=0,previous,search
  try{
    while(true){
      const {cols:w,rows:h,screen:b}=ui
      const t=chat.active,s=t.server,tabs=chat.tabs,i=tabs.indexOf(t)
      const buttons=search?findActions:w<60?['F1','F2','F3','F4','F5','F6','F7','F10']:w<80?compact:actions
      const step=Math.floor(w/buttons.length)
      const height=Math.max(1,h-5),left=w<60?12:20,right=channel(t.name)&&w>=78?16:0
      const start=Math.max(0,i-height+1),width=Math.max(1,w-left-right-2)
      const names=[...t.members.values()].sort()
      if(previous!==t)rosterTop=0
      previous=t
      rosterTop=Math.max(0,Math.min(rosterTop,names.length-height))
      const put=(x,y,value,len,fg=7,bg=0)=>b.put(x,y,safe(value).slice(0,len).padEnd(len),{fg,bg})
      const small=w<40||h<10
      b.clear()
      b.hideCursor()
      if(small)put(0,0,'F10 quit / 40x10',w)
      else{
        const id=s?tabs.filter(x=>x.server===s)[0].name:''
        const state=s?.ready?(s.socket.encrypted?'TLS':'PLAIN'):s?.socket?.destroyed?'OFFLINE':'CONNECTING'
        put(0,0,' TAF / IRC    '+(s?s.user+' @ '+id+'  '+state:'NETWORKS   /   F2 to connect'),w,0,14)
        const pending=tabs.filter(x=>x.unread).length
        put(0,1,' CHATS '+(i+1)+'/'+tabs.length+(pending?' +'+pending:''),left,15,4)
        put(left,1,' '+t.name+'   '+t.topic,w-left-right,15,4)
        if(right)put(w-right,1,' PEOPLE '+names.length,right,11,4)
        for(let y=0;y<height;y++){
          const item=tabs[start+y]
          const label=item?(item.unread?(item.mentions?'!':'+')+item.unread+' ':' ')+(item.server?tabs.filter(x=>x===x.server?.status).indexOf(item.server.status)+1+' ':'')+item.name:''
          put(0,y+2,label,left,item===t?0:item?.mentions?11:item?.unread?14:15,item===t?11:1)
          if(right)put(w-right,y+2,' '+(names[rosterTop+y]||''),right,11,1)
        }
        const encoding=ui.capabilities?.encoding
        const closed=search&&search.tab!==t
        const hit=closed?undefined:search?.current()
        const lines=scrollback(t,width,height,encoding,hit)
        lines.forEach((l,y)=>b.put(left+1,y+2,l,y===hit?.row?{fg:0,bg:14}:{fg:l.includes(' <')?15:7}))
        if(search){
          const status=closed?'Chat changed. Press Esc to leave Find.':!search.query?'Type to search this chat':hit?
            'Match '+(search.index+1)+'/'+search.hits.length+'   Newest first':'No matching messages'
          put(0,h-3,' '+status,w,11)
          const query=search.query.slice(8-w)
          put(0,h-2,' Find: '+query,w,15,4)
          put(7+query.length,h-2,' ',1,0,14)
        }else{
          put(0,h-3,' '+(error||(t.scroll?'Scrollback +'+t.scroll+'   End returns to live':'Tab next   Shift-Tab previous   PgUp/PgDn history   Enter send')),w,error?14:11)
          const off=Math.max(0,t.cursor-w+5)
          put(0,h-2,' > '+t.draft.slice(off),w,15,4)
          put(3+t.cursor-off,h-2,t.draft[t.cursor]||' ',1,0,14)
        }
        buttons.forEach((label,j)=>put(j*step,h-1,label,step,0,j%2?7:11))
      }
      const next=[w,h,i,start,rosterTop,!!search,...tabs.map(x=>x.name),...names].join('\0')
      if(layout!==next){layout=next;revision++}
      styleBars(ui, [0,1,h-1])
      if(p)p.flush(revision);else ui.flush()
      const refresh=Math.max(125,Math.ceil(1000/Math.max(1,ui.capabilities?.maxFPS ?? 8)))
      const e=p?await p.read(refresh):{key:await ui.key(refresh)}
      if(!e||(!e.key&&!e.action))continue
      let k=e.key?.name
      if(k==='f10')return
      // A server may have changed the active conversation while input was
      // pending. Never send the previous chat's draft to the new target.
      if(small||chat.active!==t)continue
      if(e.action&&(w!==ui.cols||h!==ui.rows||e.revision!==revision))continue
      try{
        if(search){
          if(e.action==='press'&&e.button===0&&e.row===h-1)k=['up','down','escape'][Math.floor(e.col/step)]
          if(e.action==='wheel')k=e.deltaRows>0?'down':'up'
          if(k==='escape'||k==='f7'){search=undefined;continue}
          if(search.tab!==t)continue
          if(k==='backspace')search.query=search.query.slice(0,-1)
          if(k==='char'&&/^[ -~]$/.test(e.key.ch)&&search.query.length<128)search.query+=e.key.ch
          if(k==='up'||k==='enter')search.current(1)
          if(k==='down')search.current(-1)
          continue
        }
        if(e.action){
          if(e.action==='wheel'){
            const d=Math.sign(e.deltaRows)*3
            if(right&&e.col>=w-right)rosterTop+=d
            else t.scroll-=d
            continue
          }
          if(e.action!=='press'||e.button!==0)continue
          if(e.row===h-1)k=['f1','f2','f3','f4','f5','f6','f7','f10'][Math.floor(e.col/step)]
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
        if(k==='f6')chat.nextUnread()
        if(k==='f7')search=new MessageSearch(t)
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
          const find=/^\/find(?: +(.*))?$/i.exec(t.draft.trim())
          if(find){
            search=new MessageSearch(t)
            search.query=(find[1]||'').slice(0,128)
          }else if(chat.submit(t.draft.trim())===true)return
          t.draft='';t.cursor=0
          if(!find)t.scroll=0
        }
      }catch(err){error=err.message}
    }
  }finally{chat.close();p?.close()}
}
