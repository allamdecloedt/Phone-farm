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
 let port,proc,socket,control
 try{
  const size=(await adb('shell','wm','size')).match(/\d+x\d+/g)?.at(-1)
  if(!size)throw Error('size')
  res.setHeader('X-Display',size)
  const version=(await run(prefix+'/bin/scrcpy',['--version'])).stdout.match(/^scrcpy ([\d.]+)/)[1]
  await adb('push',prefix+'/share/scrcpy/scrcpy-server',jar)
  port=await adb('forward','tcp:0','localabstract:scrcpy_'+id)
  if(res.destroyed)return
  proc=spawn(bin,['-s',serial,'shell','CLASSPATH='+jar,'app_process','/','com.genymobile.scrcpy.Server',version,'scid='+id,'audio=false','control='+!!res.onPointer,'clipboard_autosync=false','power_on=false','video_codec=h264','max_size=1280','max_fps=30','video_bit_rate=3000000','tunnel_forward=true','send_device_meta=false','send_codec_meta=false','send_dummy_byte=false','send_frame_meta=true','cleanup=false'],{stdio:'ignore'})
  res.once('close',()=>{socket?.destroy();control?.destroy();proc.kill()})
  proc.once('error',()=>res.destroy())
  await wait(1100)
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
  socket.setTimeout(12000,()=>socket.destroy())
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
  await Promise.allSettled([port&&adb('forward','--remove','tcp:'+port),adb('shell','rm','-f',jar)])
 }
}
