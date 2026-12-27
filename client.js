import net from 'node:net'
import tls from 'node:tls'

const fold=s=>s.toLowerCase().replace(/[[\]\\^]/g,c=>'{}|~'['[]\\^'.indexOf(c)])
const same=(a,b)=>fold(a)===fold(b)
// Match a whole IRC nickname, including the RFC1459 bracket equivalents.
const mentioned=(text,user)=>clean(text).split(/[^a-zA-Z0-9_\\[\]{}^|~\x60-]+/).some(word=>same(word,user))
export const channel=s=>/^[#&][^ ,:\x00-\x1f]+$/.test(s)
export const nick=s=>/^[a-zA-Z_\\[\]{}^|~\x60][a-zA-Z0-9_\\[\]{}^|~\x60-]{0,30}$/.test(s)
export const clean=s=>s.replace(/\x03\d{0,2}(,\d{1,2})?/g,'').replace(/[\x00-\x1f\x7f-\x9f]/g,'')
function requireValue(ok,message){if(!ok)throw Error(message)}

export class Chat {
  tabs=[]
  constructor(){
    this.home=this.active=this.tab(null,'Home')
    this.help()
  }
  help(){
    for(const line of [
      'TAF-IRC   /   Quick start',
      '/connect host nick [port] [plain]    TLS by default, port 6697',
      'Repeat /connect to use another server. Wait for welcome.',
      '/join #room    /part    /names    /nick newname',
      '/msg nick text    /query nick    /me action',
      '/close removes a conversation or disconnects a server.',
      '/quit exits all servers. Type // to send a leading slash.',
      'Tab cycles chats. Click a name in the roster to message.',
      'PgUp/PgDn scroll. Each chat keeps its own draft.',
      'F6 or /next opens unread chats, private messages and mentions first.',
      'F7 or /find text searches this chat. Up/Down browse. Esc restores the draft.'
    ])this.log(this.active,line)
  }
  tab(server,name){
    let t=this.tabs.find(t=>t.server===server&&same(t.name,name))
    if(!t){
      requireValue(this.tabs.length<100,'Close some conversations first')
      t={server,name,serial:0,lines:[],members:new Map(),draft:'',cursor:0,scroll:0,unread:0,mentions:0,topic:''}
      this.tabs.push(t)
    }
    return t
  }
  select(t){
    this.active=t
    t.unread=t.mentions=0
  }
  nextUnread(){
    const i=this.tabs.indexOf(this.active)
    const rest=[...this.tabs.slice(i+1),...this.tabs.slice(0,i)]
    const next=rest.find(t=>t.mentions)||rest.find(t=>t.unread)
    requireValue(next,'No unread conversations')
    this.select(next)
  }
  log(t,line,attention=false){
    if(!this.tabs.includes(t))return
    t.serial++
    t.lines.push(new Date().toTimeString().slice(0,5)+' '+clean(line).slice(0,1024))
    if(t.lines.length>300)t.lines.shift()
    if(t!==this.active){
      t.unread++
      if(attention)t.mentions++
    }
  }
  connect(host,user,port='6697',mode){
    requireValue(host&&/^[\w.:-]+$/.test(host)&&user&&nick(user)&&/^\d+$/.test(port)&&+port>0&&+port<=65535&&(!mode||mode==='plain'),'/connect host nick [port] [plain]')
    requireValue(this.tabs.filter(t=>t.server?.status===t).length<8,'Eight server limit')
    const s={host,user,port,ready:false}
    s.status=this.tab(s,host+':'+port)
    this.select(s.status)
    const opts={host,port:+port}
    this.log(s.status,mode?'Connecting without encryption':'Connecting with TLS')
    const socket=s.socket=mode?net.connect(opts):tls.connect({...opts,...net.isIP(host)?{}:{servername:host}})
    let pending=''
    socket.setEncoding('utf8')
    socket.setTimeout(30000,()=>socket.destroy(Error('Server timeout')))
    socket.on('error',e=>this.log(s.status,e.message))
    socket.on('close',()=>{
      s.ready=false
      for(const t of this.tabs.filter(t=>t.server===s)){
        t.members.clear()
        this.log(t,'Disconnected')
      }
    })
    socket.once(mode?'connect':'secureConnect',()=>{
      socket.write('NICK '+user+'\r\nUSER taf 0 * :TAF IRC\r\n')
    })
    socket.on('data',chunk=>{
      const lines=(pending+chunk).split('\n')
      pending=lines.pop()
      if(pending.length>8192)return socket.destroy()
      for(const line of lines){
        if(line.length>8192)return socket.destroy()
        try{this.receive(s,line.replace(/\r$/,''))}
        catch(e){this.log(s.status,e.message)}
      }
    })
  }
  send(s,line){
    requireValue(s?.socket?.writable&&s.socket.writableLength<65536,'Server unavailable')
    requireValue(!/[\r\n\0]/.test(line)&&Buffer.byteLength(line)<=510,'Invalid or oversized IRC line')
    s.socket.write(line+'\r\n')
  }
  receive(s,line){
    // A server may still send queued lines while its QUIT drains.
    if(!this.tabs.includes(s.status))return
    const m=/^(?:@\S+ )?(?::(\S+) +)?(\w+)(?: +(.*))?$/.exec(line)
    if(!m)return
    const [,prefix='',cmd,rest='']=m
    const from=prefix.split('!')[0]
    const parts=rest.match(/(?:^| +)(:.*|[^ :]\S*)/g)?.map(x=>x.trimStart().replace(/^:/,''))||[]
    const [to,arg]=parts,last=parts.at(-1)||''
    if(cmd==='PING')return this.send(s,'PONG :'+last)
    if(cmd==='001'){
      if(!to)return
      s.ready=true
      s.socket.setTimeout(300000)
      s.user=to
    }
    if(cmd==='PRIVMSG'&&to&&from){
      const dest=same(to,s.user)?from:to
      if(!channel(dest)&&!nick(dest))return
      const body=last.startsWith('\x01ACTION ')?'* '+from+' '+last.slice(8):'<'+from+'> '+last
      return this.log(this.tab(s,dest),body,same(to,s.user)||mentioned(last,s.user))
    }
    if(cmd==='353'&&channel(parts[2])){
      const t=this.tab(s,parts[2])
      for(const item of last.split(' ')){
        const n=item.replace(/^[~&@%+]+/,'').split('!')[0]
        if(nick(n)&&t.members.size<4096)t.members.set(fold(n),n)
      }
      return
    }
    if(cmd==='NICK'||cmd==='QUIT'){
      if(!from||cmd==='NICK'&&!last)return
      if(cmd==='NICK'&&same(from,s.user))s.user=last
      for(const t of this.tabs.filter(t=>t.server===s)){
        const member=t.members.delete(fold(from))
        if(member&&cmd==='NICK')t.members.set(fold(last),last)
        if(member||same(t.name,from)){
          if(same(t.name,from)&&cmd==='NICK')t.name=last
          this.log(t,'* '+from+' '+cmd+' '+last)
        }
      }
      return
    }
    if(cmd==='332'||cmd==='TOPIC'){
      const target=cmd==='332'?arg:to
      if(!channel(target))return
      const t=this.tab(s,target)
      t.topic=clean(last)
      return this.log(t,'Topic: '+last)
    }
    if(['JOIN','PART','KICK'].includes(cmd)&&channel(to)){
      const who=cmd==='KICK'?arg:from
      if(!who)return
      const t=this.tab(s,to)
      if(cmd==='JOIN'){
        if(t.members.size<4096)t.members.set(fold(who),who)
        if(same(who,s.user)){t.joined=true;if(this.active===s.status&&!this.active.draft)this.select(t)}
      }else{
        t.members.delete(fold(who))
        if(same(who,s.user))return this.drop(t)
      }
      return this.log(t,'* '+who+' '+cmd)
    }
    this.log(s.status,cmd+' '+parts.join(' '))
    if(/^[45]\d\d$/.test(cmd)&&this.active.server===s&&this.active!==s.status)this.log(this.active,last)
  }
  drop(t){
    if(t===this.home)return
    const s=t.server
    if(t===s.status){
      if(s.socket?.writable){
        s.socket.end('QUIT :Leaving TAF-IRC\r\n')
        setTimeout(()=>s.socket.destroy(),500).unref()
      }else s.socket?.destroy()
    }
    this.tabs=this.tabs.filter(x=>x!==t&&(t!==s.status||x.server!==s))
    if(!this.tabs.includes(this.active))this.select(t===s.status?this.home:s.status)
  }
  close(){for(const t of [...this.tabs])if(t===t.server?.status)this.drop(t)}
  submit(input){
    const t=this.active,s=t.server
    requireValue(!/[\r\n\0]/.test(input),'One line at a time')
    const [cmd,...args]=input.split(/ +/)
    const [target]=args
    const op=cmd.toLowerCase()
    if(op==='/connect')return this.connect(...args)
    if(op==='/help')return this.help()
    if(op==='/quit')return true
    if(op==='/next')return this.nextUnread()
    requireValue(s,'Select a server or type /help')
    if(op==='/close'||op==='/part'){
      if(op==='/part')requireValue(channel(t.name),'Select a channel')
      if(channel(t.name)&&s.ready&&t.joined)return this.send(s,'PART '+t.name)
      return this.drop(t)
    }
    if(op==='/nick'&&nick(target||''))return this.send(s,'NICK '+target)
    requireValue(s.ready,'Wait for welcome or /close and reconnect')
    if(op==='/join'&&channel(target||''))return this.send(s,'JOIN '+target)
    if(op==='/names'&&channel(t.name))return this.send(s,'NAMES '+t.name)
    if(op==='/query'||op==='/msg'){
      requireValue(nick(target||''),'Specify a nickname')
      const dest=this.tab(s,target)
      if(op==='/msg'){
        requireValue(args.length>1,'Missing message')
        const body=args.slice(1).join(' ')
        this.send(s,'PRIVMSG '+target+' :'+body)
        this.log(dest,'<'+s.user+'> '+body)
      }
      this.select(dest)
      return
    }
    requireValue(!input.startsWith('/')||input.startsWith('//')||op==='/me','Unknown command. Try /help')
    requireValue(t!==s.status&&(!channel(t.name)||t.joined),'Join a channel or use /query nick')
    const action=op==='/me',body=action?args.join(' '):input.replace(/^\/\//,'/')
    this.send(s,'PRIVMSG '+t.name+' :'+(action?'\x01ACTION '+body+'\x01':body))
    this.log(t,action?'* '+s.user+' '+body:'<'+s.user+'> '+body)
  }
}
