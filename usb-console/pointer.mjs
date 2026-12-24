// scrcpy 5.1, touch and scroll only. Coordinates use the encoded video dimensions.
export function packet({kind,x,y,w,h,amount}){
 if(![x,y,w,h].every(Number.isInteger)||w<1||h<1||w>8192||h>8192||x<0||x>=w||y<0||y>=h)return
 const scroll=kind==='scroll'
 const code=['down','up','move','cancel'].indexOf(kind)
 if(!scroll&&code<0)return
 const b=Buffer.alloc(scroll?21:32),i=scroll?1:10
 b.writeUInt32BE(x,i);b.writeUInt32BE(y,i+4);b.writeUInt16BE(w,i+8);b.writeUInt16BE(h,i+10)
 if(scroll){
  if(!Number.isFinite(amount))return
  b[0]=3
  b.writeInt16BE(Math.max(-32768,Math.min(32767,Math.round(amount*2048))),15)
 }else{
  b[0]=2;b[1]=code;b.writeBigInt64BE(-2n,2)
  b.writeUInt16BE(code===0||code===2?65535:0,22)
 }
 return b
}
export function pointerChannel(write){
 let held=null
 return msg=>{
  if(!msg||typeof msg!=='object')return
  const b=packet(msg)
  if(!b)return
  if(msg.kind==='scroll'){if(!held)write(b);return}
  if((msg.kind==='down')===!!held)return
  held=msg.kind==='down'||msg.kind==='move'?msg:null
  write(b)
 }
}
