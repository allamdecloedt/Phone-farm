// Reports carry no message, username, UI text or raw exception.
// Mirror of Wayo Ads agent-reasons.ts. Only normalize supplied reasons.
export const PHONE_FARM_AGENT_REASON_CODES=Object.freeze([
  'dm_thread_already_open','messaging_unavailable','recipient_not_found',
  'send_button_not_found','ui_timeout','attempt_without_confirm','duplicate_skipped','unknown'
])
export function normalizeAgentReasonCode(raw){
  const value=typeof raw==='string'?raw.trim().toLowerCase():''
  return PHONE_FARM_AGENT_REASON_CODES.includes(value)?value:'unknown'
}
const reasons=new Map([
  ['present','duplicate_skipped'],
  ['occupied','dm_thread_already_open'],
  ['recipient','recipient_not_found'],
  ['composer-missing','messaging_unavailable'],
  ['composer-disabled','messaging_unavailable'],
  ['send-unavailable','send_button_not_found'],
  ['screen','ui_timeout'],['field','ui_timeout'],['expired','ui_timeout']
])
export function reporter(emit){
  const phases=new Map()
  function phase(invitationId,next,reasonCode){
    const old=phases.get(invitationId)
    if(old===next || (old && next==='RECEIVED'))return
    if(old && !['RECEIVED','PROCESSING','OPENED'].includes(old) &&
       !(old==='ATTEMPTED' && next==='UNCONFIRMED'))return
    phases.set(invitationId,next)
    if(phases.size>1000)phases.delete(phases.keys().next().value)
    try{emit({invitationId,phase:next,...(reasonCode?{reasonCode}:{})})}
    catch{console.warn('Rapport indisponible',next)}
  }
  return {
    settled:id=>['ATTEMPTED','UNCONFIRMED','SKIPPED','FAILED'].includes(phases.get(id)),
    received:id=>phase(id,'RECEIVED'),
    processing:id=>phase(id,'PROCESSING'),
    outcome(id,code){
      if(code==='opened'){
        phase(id,'OPENED')
      }else if(code==='unconfirmed'){
        phase(id,'ATTEMPTED')
        phase(id,'UNCONFIRMED','attempt_without_confirm')
      }else if(code==='uncertain'){
        phase(id,'UNCONFIRMED','unknown')
      }else if(['recipient','composer-missing','composer-disabled','send-unavailable','occupied','present'].includes(code)){
        phase(id,'SKIPPED',reasons.get(code)??'unknown')
      }else if(!['duplicate','busy','opened','verified'].includes(code)){
        phase(id,'FAILED',reasons.get(code)??'unknown')
      }
    }
  }
}

// Buffer unsent reports during a short disconnect. Never replay a phone action.
export function reportChannel(){
  const pending=[]
  let socket
  function flush(){
    while(pending.length && socket?.readyState===1 && socket.bufferedAmount<65536){
      try{socket.send(pending[0])}catch{break}
      pending.shift()
    }
  }
  return {
    attach(ws){socket=ws;flush()},
    flush,
    publish({invitationId,phase,reasonCode}){
      const payload={invitationId,phase}
      if(reasonCode!==undefined)payload.reasonCode=normalizeAgentReasonCode(reasonCode)
      if(pending.length>=1000){console.error('File de rapports pleine');return}
      const frame=JSON.stringify({version:1,event:'INVITATION_REPORT',requestId:crypto.randomUUID(),
        timestamp:new Date().toISOString(),payload})
      if(Buffer.byteLength(frame)>65536){console.error('Rapport supérieur à 64 Kio');return}
      pending.push(frame)
      flush()
    }
  }
}
