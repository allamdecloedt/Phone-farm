import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtempSync} from 'node:fs'
import {reporter,reportChannel,normalizeAgentReasonCode,PHONE_FARM_AGENT_REASON_CODES} from './invitation-report.mjs'
import {opener} from './auto-open.mjs'
import {finish} from './auto-send.mjs'
import {accept} from './phone-inbox.mjs'
test('dispatch, ouverture et clic simulés, aucun faux succès ni retour en arrière',async()=>{
 const out=[],rows=new Map(),id='i1',serial='usb1'
 const channel=reportChannel()
 channel.attach({readyState:1,bufferedAmount:0,send:data=>out.push(JSON.parse(data))})
 const reports=reporter(channel.publish)
 const p={invitationId:id,device:{hardwareId:serial},instagramUsername:'private',message:'secret',send:true,sendAuthorizedAt:new Date().toISOString()}
 assert.ok(accept(rows,p,serial))
 reports.received(id)
 const row=rows.get(id)
 const a=opener({serial,rows,reports,delivery:{attempted:()=>false},dir:mkdtempSync(join(tmpdir(),'reports-')),
   adb:(command,arg)=>command==='get-devpath'?'usb:1':arg==='am'?'Status: ok':'mWakefulness=Awake\n showing=false\nmCurrentFocus=Window{0 u0 com.oppo.launcher/Home}'})
 a.queue(id)
 assert.equal(a.tick(),'opened')
 let taps=0
 const result=await finish({id,row,result:'verified',rows,delivery:{attempted:()=>false,reserve:(_id,_row,_token,act)=>act()},
  screen:()=>({text:row.text,focused:true,sendPoint:[10,20]}),tap:()=>taps++})
 reports.outcome(id,result)
 reports.received(id);reports.processing(id);reports.outcome(id,result)
 assert.equal(taps,1)
 assert.equal(out.at(-1).payload.reasonCode,'attempt_without_confirm')
 assert.deepEqual(out.map(m=>m.payload.phase),['RECEIVED','PROCESSING','ATTEMPTED','UNCONFIRMED'])
 assert.ok(out.every(m=>m.event==='INVITATION_REPORT'&&m.version===1&&m.payload.invitationId===id&&Date.parse(m.timestamp)))
 assert.equal(new Set(out.map(m=>m.requestId)).size,4)
 assert.doesNotMatch(JSON.stringify(out),/private|secret|SENT/)
})
test('motifs normalisés, échec technique et action incertaine',()=>{
 for(const [code,phase,reasonCode] of [['recipient','SKIPPED','recipient_not_found'],['composer-disabled','SKIPPED','messaging_unavailable'],['send-unavailable','SKIPPED','send_button_not_found'],['screen','FAILED','ui_timeout'],['secret error','FAILED','unknown'],['uncertain','UNCONFIRMED','unknown']]){
   const out=[],r=reporter(p=>out.push(p))
   r.received('i');r.processing('i');r.outcome('i',code)
   assert.deepEqual(out.at(-1),{invitationId:'i',phase,reasonCode})
 }
})
test('mise en attente hors connexion et reprise ordonnée sans action Android',()=>{
 const channel=reportChannel(),out=[],r=reporter(channel.publish)
 r.received('a')
 const ws={readyState:1,bufferedAmount:65536,send:m=>out.push(JSON.parse(m).payload.phase)}
 channel.attach(ws);r.processing('a')
 assert.equal(out.length,0)
 ws.bufferedAmount=0;channel.flush();channel.flush()
 assert.deepEqual(out,['RECEIVED','PROCESSING'])
 ws.readyState=3;r.outcome('a','uncertain')
 channel.attach({...ws,readyState:1})
 assert.deepEqual(out,['RECEIVED','PROCESSING','UNCONFIRMED'])
})

test('ouverture seule sans texte, sans réservation, sans clic',async()=>{
 const rows=new Map(),out=[],id='cuid'
 const reports=reporter(p=>out.push(p))
 assert.ok(accept(rows,{invitationId:id,device:{hardwareId:'usb'},instagramUsername:'sample',send:false},'usb'))
 reports.received(id)
 const row=rows.get(id)
 const agent=opener({serial:'usb',rows,reports,delivery:{attempted:()=>false},dir:mkdtempSync(join(tmpdir(),'read-only-')),
  adb:(cmd,arg)=>cmd==='get-devpath'?'usb:test':arg==='am'?'Status: ok':'mWakefulness=Awake\n showing=false\nmCurrentFocus=Window{0 u0 com.oppo.launcher/Home}',
  onOpen:()=>reports.outcome(id,'opened')})
 agent.queue(id)
 assert.equal(agent.tick(),'opened')
 assert.deepEqual(out.map(p=>p.phase),['RECEIVED','PROCESSING','OPENED'])
 assert.equal(await finish({id,row,rows,result:'verified',screen:assert.fail,tap:assert.fail}),'draft')
})

test('contrat agent-reasons et normalisation WSS sans fuite du texte brut',()=>{
 const expected=['dm_thread_already_open','messaging_unavailable','recipient_not_found','send_button_not_found','ui_timeout','attempt_without_confirm','duplicate_skipped','unknown']
 assert.deepEqual(PHONE_FARM_AGENT_REASON_CODES,expected)
 for(const code of expected)assert.equal(normalizeAgentReasonCode(' '+code.toUpperCase()+' '),code)
 for(const raw of [null,undefined,'','  ','texte privé',{}])assert.equal(normalizeAgentReasonCode(raw),'unknown')
 const channel=reportChannel(),frames=[]
 channel.attach({readyState:1,bufferedAmount:0,send:m=>frames.push(JSON.parse(m).payload)})
 channel.publish({invitationId:'a',phase:'FAILED',reasonCode:'texte privé',message:'privé'})
 channel.publish({invitationId:'b',phase:'RECEIVED'})
 assert.deepEqual(frames,[{invitationId:'a',phase:'FAILED',reasonCode:'unknown'},{invitationId:'b',phase:'RECEIVED'}])
})
test('brouillon préexistant et doublon de transport ont des effets distincts',()=>{
 const frames=[],r=reporter(p=>frames.push(p))
 r.outcome('a','present')
 r.outcome('b','occupied')
 r.outcome('c','unconfirmed')
 r.outcome('c','duplicate')
 r.outcome('c','present')
 r.outcome('d','duplicate')
 assert.deepEqual(frames.map(p=>[p.phase,p.reasonCode]),[
  ['SKIPPED','duplicate_skipped'],['SKIPPED','dm_thread_already_open'],
  ['ATTEMPTED',undefined],['UNCONFIRMED','attempt_without_confirm']])
})
