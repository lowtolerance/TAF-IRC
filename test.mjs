import './check-host.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import net from 'node:net'
import {once} from 'node:events'
import {setTimeout as pause} from 'node:timers/promises'
import {Chat} from './client.js'
import {irc} from './irc.js'
import {TerminalSession} from './vendor/src/session/index.js'
import {MemoryTransport} from './vendor/src/transport/memory.js'
import {makeCaps} from './vendor/src/term/caps.js'
import {runApp} from './vendor/src/runtime/index.js'

async function until(fn){
  for(let i=0;i<150;i++){if(fn())return;await pause(20)}
  assert.fail('Timeout waiting for '+fn)
}
async function fixture(t){
  const f={lines:[]}
  const server=net.createServer(sock=>{
    f.sock=sock
    let buf=''
    sock.on('data',chunk=>{
      const rows=(buf+chunk).split('\r\n')
      buf=rows.pop()
      for(const row of rows){
        f.lines.push(row)
        if(row.startsWith('USER ')){
          sock.write(':srv 001 sam :wel')
          sock.write('come\r\nPING :token\r\n')
        }
        if(row==='JOIN #bbs')sock.write(':sam!s@localhost JOIN :#bbs\r\n:srv 353 sam = #bbs :@alice sam\r\n')
        if(row==='PART #bbs')sock.write(':sam!s@localhost PART #bbs\r\n')
      }
    })
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{f.sock?.destroy();server.close()})
  f.command='/connect 127.0.0.1 sam '+server.address().port+' plain'
  return f
}
test('two simultaneous networks isolate matching channels and PMs',async t=>{
  const a=await fixture(t),b=await fixture(t),c=new Chat()
  t.after(()=>c.close())
  for(const f of [a,b]){
    c.submit(f.command)
    await until(()=>f.lines.includes('PONG :token'))
    c.submit('/join #bbs')
    await until(()=>c.active.members.has('alice'))
    f.room=c.active
    c.submit(f===a?'first':'second')
  }
  await until(()=>b.lines.includes('PRIVMSG #bbs :second'))
  assert.ok(a.lines.includes('PRIVMSG #bbs :first'))
  assert.ok(!a.lines.includes('PRIVMSG #bbs :second'))
  a.sock.write(':alice!a@h PRIVMSG sam :private\r\n:alice!a@h PRIVMSG #bbs :public\r\n')
  await until(()=>a.room.unread===1)
  assert.equal(c.active,b.room)
  c.select(a.room)
  c.submit('/msg alice reply')
  assert.match(c.active.lines[0],/private/)
  await until(()=>a.lines.includes('PRIVMSG alice :reply'))
  assert.ok(!b.lines.includes('PRIVMSG alice :reply'))
  a.sock.write(':alice!a@h NICK :ally\r\n')
  await until(()=>c.active.name==='ally')
  c.select(a.room)
  c.submit('/part')
  await until(()=>!c.tabs.includes(a.room))
  c.submit('/close')
  await until(()=>a.lines.some(x=>x.startsWith('QUIT')))
  assert.ok(b.room.server.ready)
})
test('reject malformed commands, line injection and oversized messages',()=>{
  const c=new Chat()
  assert.throws(()=>c.submit('/connect host sam 99999'))
  assert.throws(()=>c.submit('/connect host sam\r\nJOIN #oops'))
  assert.throws(()=>c.send({socket:{writable:true,writableLength:0}},'x'.repeat(511)))
})
for(const mouse of [false,true])test(mouse?'SGR mouse roster and chat switching':'CP437 keyboard navigation',async t=>{
  const f=await fixture(t)
  const wire=new MemoryTransport({caps:mouse?makeCaps('modern',{mouse:'sgr'}):makeCaps('ansi'),capacity:1024})
  const session=new TerminalSession(wire)
  const run=runApp(session,irc)
  const type=text=>wire.send(Buffer.from(text))
  const visible=str=>session.screen.ch.join('').includes(str)
  try{
    type(f.command+'\r')
    await until(()=>visible('welcome'))
    type('/join #bbs\r')
    await until(()=>visible('alice'))
    type(mouse?'\x1b[<0;68;3M\x1b[<0;68;3m':'/query alice\r')
    type('hello\r')
    await until(()=>f.lines.includes('PRIVMSG alice :hello'))
    type(mouse?'\x1b[<0;5;5M\x1b[<0;5;5m':'\t\t\t')
    type('board\r')
    await until(()=>f.lines.includes('PRIVMSG #bbs :board'))
    type('/quit\r')
    await run
  }finally{session.close();await run.catch(()=>{})}
})

test('default TLS refuses an untrusted server before sending registration',async t=>{
  const {execFileSync}=await import('node:child_process')
  const {mkdtempSync,readFileSync,rmSync}=await import('node:fs')
  const {tmpdir}=await import('node:os')
  const {join}=await import('node:path')
  const tls=await import('node:tls')
  const dir=mkdtempSync(join(tmpdir(),'taf-irc-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
    '-subj','/CN=localhost','-keyout','key.pem','-out','cert.pem'],{cwd:dir,stdio:'ignore'})
  let registered=false
  const server=tls.createServer({
    key:readFileSync(join(dir,'key.pem')),cert:readFileSync(join(dir,'cert.pem'))
  },sock=>sock.on('data',()=>{registered=true}))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const c=new Chat()
  t.after(()=>{c.close();server.close()})
  c.submit('/connect 127.0.0.1 sam '+server.address().port)
  await until(()=>c.active.lines.some(l=>l.includes('Disconnected')))
  assert.ok(c.active.lines.some(l=>/certificate/i.test(l)))
  assert.equal(registered,false)
})

import {createScrollback} from './scrollback.js'
test('scrollback keeps a logical position through new lines, reflow and eviction',()=>{
  const show=createScrollback(),tab={serial:5,lines:['one','two','界'.repeat(30),'four','five'],scroll:0}
  assert.deepEqual(show(tab,40,2),['four','five'])
  tab.scroll=2
  assert.equal(show(tab,40,2)[0],'界'.repeat(20))
  tab.serial++
  tab.lines.push('six')
  assert.deepEqual(show(tab,60,2,'cp437'),['?'.repeat(30),'four'])
  assert.equal(tab.scroll,2)
  const other={serial:1,lines:['e\u0301\x1b\u202e'],scroll:0}
  assert.deepEqual(show(other,38,2,'cp437'),['é??'])
  tab.lines.splice(0,3)
  assert.deepEqual(show(tab,60,2),['four','five'])
  tab.scroll=0
  assert.deepEqual(show(tab,60,2),['five','six'])
})
