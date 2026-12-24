import {spawn,execFileSync} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {createConnection} from 'node:net'
import {once} from 'node:events'
import {setTimeout as wait} from 'node:timers/promises'
import {adbBin,bin} from './config.mjs'
const serial=process.argv[2]
const adb=(...args)=>execFileSync(adbBin,['-s',serial,...args],{timeout:10000,encoding:'utf8',maxBuffer:4194304})
export function inspect(xml,user){
  if(!user)throw Error('recipient')
  return composer(xml,user)
}
function composer(xml,user){
  const attr=(s,k)=>s?.match(new RegExp(' '+k+'="([^"]*)"'))?.[1]?.replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&quot;','"').replaceAll('&apos;',"'").replaceAll('&#10;','\n').replaceAll('&amp;','&')
  const nodes=xml.match(/<node [^>]*>/g)||[]
  function one(id){
    const items=nodes.filter(n=>attr(n,'package')==='com.instagram.android'&&attr(n,'resource-id')==='com.instagram.android:id/'+id)
    if(items.length!==1)throw Error('screen')
    return items[0]
  }
  if(user && attr(one('header_title'),'text')?.trim().toLowerCase().replace(/^@/,'')!==user)throw Error('recipient')
  if(user && !nodes.some(n=>attr(n,'resource-id')==='com.instagram.android:id/row_thread_composer_edittext'))throw Error('composer-missing')
  const field=one('row_thread_composer_edittext')
  if(attr(field,'enabled')==='false')throw Error('composer-disabled')
  const b=attr(field,'bounds')?.match(/^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/)?.map(Number)
  if(!b||b[1]>=b[3]||b[2]>=b[4]||attr(field,'enabled')!=='true'||attr(field,'class')!=='android.widget.EditText')throw Error('field')
  const text=attr(field,'text')
  const buttons=nodes.filter(n=>attr(n,'package')==='com.instagram.android' &&
    attr(n,'resource-id')==='com.instagram.android:id/row_thread_composer_send_button_container')
  let sendPoint
  if(buttons.length===1 && attr(buttons[0],'enabled')==='true' && attr(buttons[0],'clickable')==='true'){
    const box=attr(buttons[0],'bounds')?.match(/^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/)?.map(Number)
    if(box && box[1]<box[3] && box[2]<box[4] && box[1]>=b[3] && box[2]<b[4] && box[4]>b[2])
      sendPoint=[String((box[1]+box[3])>>1),String((box[2]+box[4])>>1)]
  }
  const inactive=buttons.length===1 && attr(buttons[0],'enabled')==='false' &&
    !nodes.some(n=>attr(n,'resource-id')==='com.instagram.android:id/row_thread_composer_send_button')
  return {text,sendPoint,empty:['','Votre message…','Message…','Message...'].includes(text)&&(inactive||!xml.includes('id/row_thread_composer_send_button')),focused:attr(field,'focused')==='true',point:[String((b[1]+b[3])>>1),String((b[2]+b[4])>>1)]}
}
function snapshot(){
  return adb('shell','umask 077; f=$(mktemp /data/local/tmp/wayo.XXXXXX) || exit 1; trap \'rm -f "$f"\' EXIT; uiautomator dump "$f" >/dev/null && cat "$f"')
}
export function screen(user){
  return inspect(snapshot(),user)
}
export function navigationState(previous,xml=snapshot(),recovering=false){
  const nodes=xml.match(/<node [^>]*>/g)||[]
  if(nodes.some(n=>/class="[^"]*(Dialog|PopupWindow)"|resource-id="[^"]*(dialog_|alertTitle|permission_allow)/i.test(n)))return {empty:false}
  const ig=nodes.filter(n=>n.includes(' package="com.instagram.android"'))
  const has=(id,selected=false)=>ig.some(n=>n.includes('resource-id="com.instagram.android:id/'+id+'"')&&(!selected||n.includes(' selected="true"')))
  if(has('direct_inbox_action_bar') && has('direct_tab',true) && has('list_container') &&
     !has('row_thread_composer_edittext') && !has('direct_thread_header') &&
     !nodes.some(n=>n.includes('EditText"')))return {inbox:true}
  const editors=nodes.filter(n=>n.includes('EditText"'))
  if(has('direct_thread_header')||has('header_title')){
    if(!editors.length&&!has('row_thread_composer_edittext'))return {canNavigate:true}
    if(editors.length===1 && ig.includes(editors[0]) &&
       editors[0].includes('id/row_thread_composer_edittext"') && editors[0].includes(' enabled="false"') &&
       editors[0].includes(' focused="false"'))return {canNavigate:true}
  }
  // Un écran Instagram sans éditeur permet seulement de suivre le lien du destinataire.
  if(ig.length && !has('direct_inbox_action_bar') && !has('direct_thread_header') &&
     !has('row_thread_composer_edittext') && !has('row_thread_composer_send_button_container') &&
     !nodes.some(n=>n.includes('EditText"')))return {canNavigate:true}
  // Lire le champ sans interpréter le titre uniquement pour quitter la conversation.
  // La rédaction et le clic passent toujours par inspect avec le destinataire attendu.
  if(has('row_thread_composer_edittext') && nodes.filter(n=>n.includes('EditText"')).length===1){
    const state=composer(xml)
    if(!state.sendPoint && state.empty)return {canNavigate:true}
    if(recovering?.user && !state.sendPoint && state.text===recovering.text &&
       inspect(xml,recovering.user).text===recovering.text)return {canNavigate:true}
    if(recovering && !state.focused && state.text!==undefined)return {canNavigate:true}
  }
  if(!previous)return {empty:false}
  return inspect(xml,previous)
}
async function control(fn){
  const scid='0'+randomBytes(4).toString('hex').slice(1)
  const jar='/data/local/tmp/wayo-'+scid+'.jar'
  const version=execFileSync(bin+'/bin/scrcpy',['--version'],{encoding:'utf8'}).match(/^scrcpy ([\d.]+)/)?.[1]
  if(!version)throw Error('scrcpy')
  let port,proc,socket
  try{
    adb('push',bin+'/share/scrcpy/scrcpy-server',jar)
    port=adb('forward','tcp:0','localabstract:scrcpy_'+scid).trim()
    proc=spawn(adbBin,['-s',serial,'shell','CLASSPATH='+jar,'app_process','/','com.genymobile.scrcpy.Server',version,'scid='+scid,'video=false','audio=false','control=true','tunnel_forward=true','send_device_meta=false','send_dummy_byte=true','clipboard_autosync=false','cleanup=false'],{stdio:['ignore','pipe','pipe']})
    let logs=''
    for(const stream of [proc.stdout,proc.stderr])stream.on('data',d=>logs=(logs+d).slice(-500))
    await wait(1300)
    if(proc.exitCode!==null){console.warn(logs.slice(0,200));throw Error('server')}
    socket=createConnection({host:'127.0.0.1',port:Number(port)})
    socket.setTimeout(6000,()=>socket.destroy())
    socket.on('error',()=>{})
    const [dummy]=await once(socket,'data',{signal:AbortSignal.timeout(4000)})
    if(dummy.length!==1||dummy[0]!==0)throw Error('handshake')
    await fn(socket)
  }finally{
    socket?.destroy()
    if(port)try{adb('forward','--remove','tcp:'+port)}catch{}
    if(proc)proc.kill()
    adb('shell','rm','-f',jar)
  }
}
// La vue précédente peut rester visible après le retour de "am start -W".
export async function waitForRecipient(read,valid,pause=wait){
  let reason='screen'
  for(let attempt=0;attempt<4;attempt++){
    if(attempt)await pause(600)
    if(!valid())throw Error('order-changed-or-expired')
    try{
      const state=read()
      if(!valid())throw Error('order-changed-or-expired')
      return state
    }catch(e){
      if(!['recipient','screen','field','composer-missing','composer-disabled'].includes(e.message))throw e
      reason=e.message
    }
  }
  throw Error(reason)
}
export async function draft(row,valid=()=>true){
  if((row.send&&!row.text.trim())||Buffer.byteLength(row.text)>1000||!adb('get-devpath').trim().startsWith('usb:'))return 'invalid'
  const check=()=>screen(row.user)
  const initial=await waitForRecipient(check,valid)
  if(!row.send&&!row.text.trim())return 'opened'
  if(initial.text===row.text)return 'present'
  if(!initial.empty)return 'occupied'
  if(!initial.focused)adb('shell','input','tap',...initial.point)
  await control(async socket=>{
    const before=check()
    if(!valid())throw Error('order-changed-or-expired')
    if(!before.focused||!before.empty)throw Error('not-empty-or-unfocused')
    const data=Buffer.from(row.text)
    const packet=Buffer.alloc(14+data.length)
    packet[0]=9
    packet.writeBigUInt64BE(1n,1)
    packet[9]=1
    packet.writeUInt32BE(data.length,10)
    data.copy(packet,14)
    socket.write(packet)
    await wait(900)
  })
  return check().text===row.text?'verified':'unverified'
}
export const probe=()=>control(async()=>console.log('scrcpy ready'))
