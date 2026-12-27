import {live} from './live.mjs'
import {createServer} from 'node:http'
import {execFile,spawn} from 'node:child_process'
import {promisify} from 'node:util'
import {readFileSync,writeFileSync,renameSync,mkdirSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
const host='127.0.0.1:47870',token=randomUUID(),run=promisify(execFile)
import {home,bin} from '../mac-agent/config.mjs'
import {pathToFileURL} from 'node:url'
const dir=pathToFileURL(home+'/')
mkdirSync(dir,{recursive:true,mode:0o700})
const path=new URL('console-devices.json',dir)
const labels=new Map(),windows=new Map()
try{for(const d of JSON.parse(readFileSync(path)))labels.set(d.serial,d)}
catch(e){if(e.code!=='ENOENT')throw e
}
const adb=async(...args)=>(await run(bin+'/bin/adb',args,{timeout:4500})).stdout
const fault=e=>String(e?.stderr||e?.message||e).match(/[A-Za-z_$][\w$]*Exception/)?.[0]||'GESTE_REFUSE'
// Accept the local host and public tunnels (ngrok, Cloudflare), keeping requests same-origin otherwise.
const tunnel=/(^|\.)(ngrok(-free)?\.(app|io|dev)|trycloudflare\.com):?\d*$/i
const allowedHost=h=>h===host||tunnel.test(h||'')
const sameOrigin=r=>r.headers.origin===`http://${host}`||r.headers.origin===`https://${r.headers.host}`||r.headers.origin===`http://${r.headers.host}`
export function devices(text){
 return text.split(/\r?\n/).filter(l=>/^[-\w.]+\s+(device|unauthorized|offline)\s+.*\busb:\S+/.test(l)).map(l=>{
 const [serial,state]=l.split(/\s+/)
 return {serial,state,model:l.match(/\bmodel:(\S+)/)?.[1]?.replaceAll('_',' '),usb:l.match(/\busb:(\S+)/)[1]}
 })
}
const scan=async()=>devices(await adb('devices','-l'))
async function details(d){
 if(d.state!=='device')return
 try{
 const [brand,version,...battery]=(await adb('-s',d.serial,'shell','getprop ro.product.manufacturer; getprop ro.build.version.release; dumpsys battery')).replaceAll('\r','').split('\n')
 const b=battery.join('\n')
 Object.assign(d,{brand,version,battery:Number(b.match(/level: (\d+)/)?.[1]),charging:/status: (2|5)\b/.test(b)})
 }catch{d.partial=true}
}
let inflight
async function inventory(){
 const list=await scan()
 let i=0
 await Promise.all(Array.from({length:Math.min(6,list.length)},async()=>{while(i<list.length)await details(list[i++])}))
 for(const [serial] of labels)if(!list.some(d=>d.serial===serial))list.push({serial,state:'absent'})
 return list.map(d=>({...labels.get(d.serial),...d,mirror:windows.has(d.serial)}))
}
function assign(serial,{name,hub,port}){
 if(typeof name!=='string'||name.length>40||!Number.isInteger(hub)||!Number.isInteger(port)||!(hub===0&&port===0||hub>=1&&hub<=3&&port>=1&&port<=10))return 'Paramètres invalides.'
 if(hub&&[...labels.values()].some(d=>d.serial!==serial&&d.hub===hub&&d.port===port))return 'Cet emplacement est déjà attribué.'
 const next=new Map(labels)
 if(!name.trim()&&!hub)next.delete(serial)
 else next.set(serial,{serial,name:name.trim(),hub,port})
 const tmp=new URL('console-devices.tmp',dir)
 writeFileSync(tmp,JSON.stringify([...next.values()]),{mode:0o600})
 renameSync(tmp,path)
 labels.clear();for(const [k,v] of next)labels.set(k,v)
}
async function action({serial,action,...data}){
 const child=windows.get(serial)
 if(action==='close'){child?.kill();return}
 const device=(await scan()).find(d=>d.serial===serial)
 if(device?.state==='device'&&['tap','swipe'].includes(action)){
   const {x,y,width,height}=data
   if(![x,y,width,height].every(Number.isInteger)||x<0||y<0||x>=width||y>=height||width>8000||height>8000)return 'Coordonnées invalides.'
   if(action==='swipe'){
     const {x2,y2,duration}=data
     if(![x2,y2,duration].every(Number.isInteger)||x2<0||y2<0||x2>=width||y2>=height||duration<100||duration>650||Math.hypot(x2-x,y2-y)<8)return 'Glissement invalide.'
     try{await adb('-s',serial,'shell','input','swipe',...[x,y,x2,y2,duration].map(String))}catch(e){return fault(e)}
   }else try{await adb('-s',serial,'shell','input','tap',String(x),String(y))}catch(e){return fault(e)}
   return
 }
 if(action==='save'&&(device||labels.has(serial)))return assign(serial,data)
 if(device?.state!=='device'||action!=='open')return 'Téléphone USB indisponible ou non autorisé.'
 if(child){
   const exited=new Promise(resolve=>child.once('exit',resolve))
   child.kill()
   await Promise.race([exited,new Promise(resolve=>setTimeout(resolve,1500))])
 }
 if(windows.has(serial))return 'Fenêtre en cours de fermeture, réessayez.'
 const proc=spawn(bin+'/bin/scrcpy',['--serial',serial,'--no-audio','--max-size=1280','--always-on-top','--window-x=80','--window-y=90','--window-height=680','--window-title','Wayo · '+(labels.get(serial)?.name||device.model||serial)],{stdio:'ignore'})
 windows.set(serial,proc)
 const clear=()=>{if(windows.get(serial)===proc)windows.delete(serial)}
 proc.once('exit',clear);proc.once('error',clear)
 await new Promise(r=>setTimeout(r,2200))
 if(windows.get(serial)===proc){
   await run('/usr/bin/osascript',['-l','JavaScript','-e','ObjC.import("AppKit");const app=$.NSRunningApplication.runningApplicationWithProcessIdentifier('+proc.pid+');app.unhide;app.activateWithOptions(3)'],{timeout:3000}).catch(()=>{})
 }
 if(!windows.has(serial))return 'Ouverture impossible. Vérifiez le câble USB et scrcpy.'
}
const files={'/video.js':'video.js','/':'index.html','/app.js':'app.js','/style.css':'style.css'}
const server=createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self' ws://127.0.0.1:47870 wss:; img-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
 const json=(status,data)=>res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(data))
 if(!allowedHost(req.headers.host))return json(403,{})
 try{
 if(req.method==='GET'&&Object.hasOwn(files,req.url)){
 const mime=req.url==='/'?'text/html':req.url.endsWith('.js')?'text/javascript':'text/css'
 return res.writeHead(200,{'Content-Type':mime+'; charset=utf-8'}).end(readFileSync(new URL(files[req.url],import.meta.url),'utf8').replace('__TOKEN__',token))
 }
 if(req.headers['x-wayo-local']!==token)return json(403,{})
 if(req.method==='GET'&&req.url.startsWith('/live/')){
   const id=req.url.slice(6)
   if(!(await scan()).some(d=>d.serial===id&&d.state==='device'))return json(409,{})
   return live(id,res).catch(()=>res.destroy())
 }
 if(req.method==='GET'&&req.url.startsWith('/preview/')){
   const id=req.url.slice(9)
   if(!(await scan()).some(d=>d.serial===id&&d.state==='device'))return json(409,{})
   const {stdout}=await run(bin+'/bin/adb',['-s',id,'exec-out','screencap','-p'],{encoding:'buffer',maxBuffer:24000000,timeout:6000})
   if(stdout.length<32||stdout.readUInt32BE(0)!==0x89504e47)return json(503,{})
   return res.writeHead(200,{'Content-Type':'image/png'}).end(stdout)
 }
 if(req.method==='GET'&&req.url==='/devices'){
 inflight??=inventory().finally(()=>{inflight=null})
 return json(200,await inflight)
 }
 if(req.method==='POST'&&req.url==='/action'&&sameOrigin(req)){
 let body='';for await(const part of req){body+=part;if(body.length>2048)return json(413,{})}
 const error=await action(JSON.parse(body))
 return json(error?409:200,{error})
 }
 json(404,{})
 }catch{json(503,{error:'Opération indisponible. Vérifiez ADB et la connexion USB.'})}
})
if(import.meta.main)server.listen(47870,'127.0.0.1',()=>console.log('http://'+host))

// Un canal local distinct par écran laisse les connexions HTTP libres pour les gestes.
import {WebSocketServer} from 'ws'
const videoSockets=new WebSocketServer({noServer:true,maxPayload:262144,perMessageDeflate:false})
server.on('upgrade',(req,socket,head)=>{
 if(!allowedHost(req.headers.host)||!sameOrigin(req)||req.url!=='/video')return socket.destroy()
 videoSockets.handleUpgrade(req,socket,head,ws=>{
  ws.on('error',()=>ws.terminate())
  const timeout=setTimeout(()=>ws.terminate(),5000)
  ws.once('message',async raw=>{
   clearTimeout(timeout)
   try{
    const msg=JSON.parse(raw.toString())
    if(msg.token!==token||!(await scan()).some(d=>d.serial===msg.serial&&d.state==='device'))return ws.close(1008)
    if(ws.readyState!==1)return
    const sink={
     get destroyed(){return ws.readyState!==1},
     get writableLength(){return ws.bufferedAmount},
     headersSent:false,
     onPointer(handler){
      if(ws.readyState!==1)return
      ws.on('message',raw=>{try{handler(JSON.parse(raw.toString()))}catch{}})
      ws.send('pointer-ready')
     },
     setHeader(name,v){if(name==='X-Display')ws.send(v)},
     writeHead(){this.headersSent=true},
     write(b){if(!this.destroyed)ws.send(b)},
     once:(...args)=>ws.once(...args),
     end:()=>ws.close()
    }
    await live(msg.serial,sink)
   }catch{ws.terminate()}
  })
 })
})
