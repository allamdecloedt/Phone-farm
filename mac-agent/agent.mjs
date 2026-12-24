import {reportChannel} from './invitation-report.mjs'
import {execFile,fork} from 'node:child_process'
import {promisify} from 'node:util'
import {randomUUID} from 'node:crypto'
import {config,home,credentials,adbBin,bin} from './config.mjs'
import {mkdirSync,renameSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import WebSocket from 'ws'

export function inventory(text,devices){
  const usb=new Set(text.split(/\r?\n/).filter(line=>/^\S+\s+device\s+.*\busb:\S+/.test(line)).map(line=>line.split(/\s+/)[0]))
  return devices.filter(d=>usb.has(d.serial)).map(({serial:id})=>({id,connectionStatus:'ONLINE',adbStatus:'AUTHORIZED',usbConnected:true}))
}
export function target(msg,c,connected){
  const p=msg?.payload
  if(msg?.version!==1||msg.event!=='INVITATION_DISPATCH'||(msg.agentId!==undefined&&msg.agentId!==c.agentId)||
    typeof p?.invitationId!=='string'||!p.invitationId||!connected.has(p.device?.hardwareId))return
  return c.devices.find(d=>d.serial===p.device.hardwareId&&d.mode!=='inventory')
}
async function scan(){
  const {stdout}=await promisify(execFile)(adbBin,['devices','-l'],{timeout:4500,env:{PATH:process.env.PATH,HOME:process.env.HOME}})
  return stdout
}
async function main(){
  process.umask(0o077)
  if(process.argv.includes('--usb')){console.log(await scan());return}
  if(process.argv.includes('--fingerprint')){credentials();return}
  const c=config()
  const tls=credentials()
  if(process.argv.includes('--check')){
    console.log(c.agentId,'USB autorisés',inventory(await scan(),c.devices).length,'/',c.devices.length)
    return
  }
  mkdirSync(home,{recursive:true,mode:0o700})
  const reports=reportChannel()
  const children=new Map()
  let connected=new Set(),retries=0,stopping=false,ws,ack=null
  function stopPhone(id){
    const child=children.get(id)
    if(child){children.delete(id);child.kill()}
  }
  function status(state){
    const path=join(home,'status.json')
    writeFileSync(path+'.tmp',JSON.stringify({agentId:c.agentId,state,lastAck:ack,online:connected.size,updated:new Date()})+'\n')
    renameSync(path+'.tmp',path)
  }
  function route(msg){
    const d=target(msg,c,connected)
    if(!d)return
    let child=children.get(d.serial)
    if(!child){
      child=fork(new URL('./device.mjs',import.meta.url),[d.serial,d.mode,String(47831+(d.hub-1)*10+d.slot-1)],{
        env:{HOME:process.env.HOME,PATH:process.env.PATH,WAYO_HOME:home,WAYO_BREW_PREFIX:bin},silent:false
      })
      children.set(d.serial,child)
      child.on('message',message=>{
        if(children.get(d.serial)===child && message?.event==='INVITATION_REPORT')
          reports.publish(message.payload)
      })
      child.on('error',()=>console.error('Erreur du processus appareil'))
      child.once('exit',()=>{if(children.get(d.serial)===child)children.delete(d.serial)})
    }
    if(child.connected)child.send(msg.payload)
  }
  function connect(){
    if(stopping)return
    ws=new WebSocket(c.url,{...tls,handshakeTimeout:9000,maxPayload:65536,perMessageDeflate:false})
    const socket=ws,timers=[]
    let last=Date.now(),scanning=false,initialized=false
    const pending=[]
    function send(event,payload={}){
      if(socket.readyState===WebSocket.OPEN&&socket.bufferedAmount<65536)
        socket.send(JSON.stringify({version:1,event,requestId:randomUUID(),timestamp:new Date().toISOString(),payload}))
    }
    async function refresh(){
      reports.flush()
      if(scanning)return
      scanning=true
      try{
        const devices=inventory(await scan(),c.devices)
        if(socket.readyState!==WebSocket.OPEN)return
        connected=new Set(devices.map(d=>d.id))
        for(const id of children.keys())if(!connected.has(id))stopPhone(id)
        initialized=true
        for(const msg of pending.splice(0))route(msg)
        send('DEVICE_INVENTORY',{devices})
        status('connected')
      }catch{if(socket.readyState===WebSocket.OPEN){status('adb_error');socket.terminate()}}
      finally{scanning=false}
    }
    socket.on('open',()=>{
      send('AGENT_HEARTBEAT');reports.attach(socket);refresh()
      timers.push(setInterval(refresh,5000),setInterval(()=>{
        if(Date.now()-last>45000)socket.terminate()
        else send('AGENT_HEARTBEAT')
      },15000))
    })
    socket.on('message',data=>{
      try{
        const msg=JSON.parse(data.toString())
        if(msg.version!==1)return
        if(msg.event==='ACK'){last=Date.now();ack=new Date();retries=0}
        else if(msg.event==='ERROR'){status('gateway_error');socket.terminate()}
        else if(msg.event==='INVENTORY_REQUEST')refresh()
        else if(initialized)route(msg)
        else if(pending.length<200)pending.push(msg)
      }catch{console.error('Événement invalide')}
    })
    socket.on('error',e=>console.error('WSS',e.code||'erreur de connexion'))
    socket.on('close',()=>{
      timers.forEach(clearInterval)
      connected.clear()
      for(const id of children.keys())stopPhone(id)
      status('offline')
      if(!stopping)setTimeout(connect,Math.min(60000,2000*2**Math.min(retries++,5))+Math.random()*1000)
    })
  }
  function stop(){stopping=true;ws?.terminate();for(const id of children.keys())stopPhone(id);status('stopped');process.exit(0)}
  process.once('SIGTERM',stop);process.once('SIGINT',stop)
  connect()
}
if(import.meta.main)main().catch(e=>{console.error(e.message);process.exitCode=1})
