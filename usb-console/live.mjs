import {bin as prefix} from '../mac-agent/config.mjs'
import {pointerChannel} from './pointer.mjs'
import {once} from 'node:events'
import {spawn,execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {randomBytes} from 'node:crypto'
import {createConnection} from 'node:net'
import {setTimeout as wait} from 'node:timers/promises'
const run=promisify(execFile),bin=prefix+'/bin/adb'
export async function live(serial,res){
 const id='0'+randomBytes(4).toString('hex').slice(1)
 const jar='/data/local/tmp/wayo-preview-'+id+'.jar'
 const adb=async(...args)=>(await run(bin,['-s',serial,...args],{timeout:6000})).stdout.trim()
 // Arrêter tout serveur scrcpy résiduel sur l'appareil : sinon ils s'empilent
 // (un par ouverture de tuile) et saturent le CPU du téléphone.
 const reap=()=>adb('shell','pkill','-f','com.genymobile.scrcpy.Server').catch(()=>'')
 let port,proc,socket,control
 try{
  const size=(await adb('shell','wm','size')).match(/\d+x\d+/g)?.at(-1)
  if(!size)throw Error('size')
  res.setHeader('X-Display',size)
  const version=(await run(prefix+'/bin/scrcpy',['--version'])).stdout.match(/^scrcpy ([\d.]+)/)[1]
  await reap()
  await adb('push',prefix+'/share/scrcpy/scrcpy-server',jar)
  port=await adb('forward','tcp:0','localabstract:scrcpy_'+id)
  if(res.destroyed)return
  proc=spawn(bin,['-s',serial,'shell','CLASSPATH='+jar,'app_process','/','com.genymobile.scrcpy.Server',version,'scid='+id,'log_level=info','audio=false','control='+!!res.onPointer,'tunnel_forward=true','send_device_meta=false','send_dummy_byte=false','send_stream_meta=true','send_frame_meta=true','max_size=1280','max_fps=30','video_bit_rate=3000000'],{stdio:'ignore'})
  res.once('close',()=>{socket?.destroy();control?.destroy();proc.kill()})
  proc.once('error',()=>res.destroy())
  proc.once('exit',()=>{socket?.destroy();control?.destroy()})
  // Attendre que le serveur écoute vraiment : sur les appareils lents (Nokia 3.4 / Android 12)
  // le démarrage dépasse facilement 8 s, là où un Galaxy S attend ~1 s.
  const deadline=Date.now()+30000
  for(;;){
   if(res.destroyed||proc.exitCode!==null)throw Error('server')
   const unix=await adb('shell','cat','/proc/net/unix').catch(()=>'')
   if(unix.includes('scrcpy_'+id))break
   if(Date.now()>deadline)throw Error('server')
   await wait(250)
  }
  if(res.destroyed||proc.exitCode!==null)throw Error('server')
  socket=createConnection({host:'127.0.0.1',port:Number(port)})
  if(res.onPointer){
   await once(socket,'connect')
   if(res.destroyed)return
   control=createConnection({host:'127.0.0.1',port:Number(port)})
   control.setNoDelay(true)
   control.on('error',()=>socket.destroy())
   control.once('close',()=>socket.destroy())
   control.resume()
   await once(control,'connect')
   res.onPointer(pointerChannel(b=>{
    if(control.writable)control.write(b)
   }))
  }
  socket.setNoDelay(true)
  for await(const buf of socket){
   if(res.destroyed)break
   if(!res.headersSent)res.writeHead(200,{'Content-Type':'application/octet-stream','Cache-Control':'no-store'})
   if(res.writableLength>2000000)break
   res.write(buf)
  }
 }finally{
  control?.destroy()
  socket?.destroy()
  proc?.kill()
  if(!res.destroyed){if(!res.headersSent)res.writeHead(503);res.end()}
  await Promise.allSettled([reap(),port&&adb('forward','--remove','tcp:'+port),adb('shell','rm','-f',jar)])
 }
}
