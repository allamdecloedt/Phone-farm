export async function stream(device,headers,signal,draw,onPointer){
 if(!window.VideoDecoder)throw Error('codec')
 const ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/video')
 ws.binaryType='arraybuffer'
 signal.addEventListener('abort',()=>ws.close(),{once:true})
 let dims
 const body=new ReadableStream({start(controller){
  ws.onopen=()=>ws.send(JSON.stringify({serial:device,token:headers['X-Wayo-Local']}))
  ws.onmessage=e=>{
   if(e.data==='pointer-ready'){
    onPointer(msg=>{if(ws.readyState===1)ws.send(JSON.stringify(msg))})
    return
   }
   if(typeof e.data==='string'){dims=e.data.split('x').map(Number);return}
   if(!dims?.[0]||!dims[1]){ws.close();return}
   controller.enqueue(new Uint8Array(e.data))
  }
  ws.onclose=()=>controller.close()
 }})
 let buf=new Uint8Array(),first=true,config,failed=false,waiting=true,ts=0
 const decoder=new VideoDecoder({output:frame=>{
  try{
   const [a,b]=[Math.min(...dims),Math.max(...dims)]
   if(!signal.aborted)draw(frame,...(frame.displayWidth>frame.displayHeight?[b,a]:[a,b]))
  }finally{frame.close()}
 },error:()=>{failed=true}})
 try{
 for await(const data of body){
  if(failed)throw Error('decode')
  const joined=new Uint8Array(buf.length+data.length)
  joined.set(buf);joined.set(data,buf.length);buf=joined
  if(first){
   if(buf.length<4)continue
   if(new DataView(buf.buffer).getUint32(0)!==0x68323634)throw Error('codec')
   first=false;buf=buf.subarray(4)
  }
  while(buf.length>=12){
   const flags=buf[0]
   if(flags&128){buf=buf.subarray(12);waiting=true;continue}
   const length=new DataView(buf.buffer,buf.byteOffset,12).getUint32(8)
   if(length>4194304)throw Error('size')
   if(buf.length<length+12)break
   let packet=buf.subarray(12,12+length)
   buf=buf.subarray(12+length)
   if(flags&64){
    config=packet.slice()
    const sps=config.findIndex((b,i)=>i>=3&&config[i-1]===1&&(b&31)===7)
    if(sps<0)throw Error('config')
    const avc=Array.from(config.slice(sps+1,sps+4),n=>n.toString(16).padStart(2,'0')).join('')
    decoder.configure({codec:'avc1.'+avc,optimizeForLatency:true})
    waiting=true;continue
   }
   const key=!!(flags&32)
   if(!config||waiting&&!key)continue
   if(key){
    waiting=false
    const full=new Uint8Array(config.length+packet.length)
    full.set(config);full.set(packet,config.length);packet=full
   }
   if(decoder.decodeQueueSize>15)throw Error('latency')
   decoder.decode(new EncodedVideoChunk({type:key?'key':'delta',timestamp:ts+=33333,data:packet}))
  }
 }
 }finally{if(decoder.state!=='closed')decoder.close()}
}
