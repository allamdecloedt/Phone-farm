// scrcpy 5.1 control messages: 2 = touch, 3 = scroll, 9 = set clipboard.
// Touch/scroll coordinates use the encoded video dimensions.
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
// SET_CLIPBOARD: type(1) + sequence(8) + paste(1) + length(4) + utf8.
// With paste=1 the device also presses PASTE, inserting the text in the focused field.
let sequence=0
export function clipboard(text,paste){
 if(typeof text!=='string'||!text)return
 const t=Buffer.from(text,'utf8')
 if(t.length>262130)return
 const b=Buffer.alloc(14+t.length)
 b[0]=9
 b.writeBigUInt64BE(BigInt(++sequence),1)
 b[9]=paste?1:0
 b.writeUInt32BE(t.length,10)
 t.copy(b,14)
 return b
}
// INJECT_KEYCODE: type(1) + action(1) + keycode(4) + repeat(4) + metaState(4).
export function key({action,keycode,repeat=0,meta=0}){
 if(action!==0&&action!==1)return
 if(!Number.isInteger(keycode)||keycode<0)return
 const b=Buffer.alloc(14)
 b[0]=0;b[1]=action
 b.writeUInt32BE(keycode,2);b.writeUInt32BE(repeat,6);b.writeUInt32BE(meta,10)
 return b
}
// INJECT_TEXT: type(1) + length(4) + utf8 (scrcpy limite à 300 octets par message).
export function text(str){
 if(typeof str!=='string'||!str)return
 const t=Buffer.from(str,'utf8')
 if(t.length>300)return
 const b=Buffer.alloc(5+t.length)
 b[0]=1;b.writeUInt32BE(t.length,1);t.copy(b,5)
 return b
}
export function pointerChannel(write){
 let held=null
 const send=b=>{if(b)write(b)}
 return msg=>{
  if(!msg||typeof msg!=='object')return
  if(msg.kind==='paste'){send(clipboard(msg.text,true));return}
  if(msg.kind==='key'){send(key(msg));return}
  if(msg.kind==='text'){send(text(msg.text));return}
  const b=packet(msg)
  if(!b)return
  if(msg.kind==='scroll'){if(!held)write(b);return}
  if((msg.kind==='down')===!!held)return
  held=msg.kind==='down'||msg.kind==='move'?msg:null
  write(b)
 }
}
