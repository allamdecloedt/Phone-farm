import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {finish,orderIssue} from './auto-send.mjs'
import {accept} from './phone-inbox.mjs'
import {dispatcher} from './phone-dispatch.mjs'
import {inspect} from './oppo-draft.mjs'
function scenario(){
  const rows=new Map(),id='sample'
  const p={invitationId:id,instagramUsername:'test',device:{hardwareId:'OPPO'},message:'Été 👋',send:true,sendAuthorizedAt:new Date().toISOString()}
  accept(rows,p,'OPPO')
  const row=rows.get(id)
  const calls=[]
  const dir=mkdtempSync(join(tmpdir(),'farm-sim-'))
  const delivery=dispatcher('OPPO',dir,()=>assert.fail())
  const xml=['header_title','row_thread_composer_edittext','row_thread_composer_send_button_container'].map((name,i)=>
    `<node package="com.instagram.android" resource-id="com.instagram.android:id/${name}" enabled="true" clickable="true" focused="true" class="android.widget.EditText" bounds="${i===2?'[40,20][60,40]':'[10,20][30,40]'}" text="${['test',row.text,''][i]}"/>`).join('')
  return {rows,id,row,result:'verified',delivery,dir,calls,screen:user=>inspect(xml,user),tap:(...args)=>calls.push(args)}
}
test('un seul clic simulé pour une commande explicite, blocage après redémarrage',async()=>{
 const c=scenario()
 assert.equal(await finish(c),'unconfirmed')
 c.delivery=dispatcher('OPPO',c.dir)
 assert.equal(await finish(c),'duplicate')
 assert.deepEqual(c.calls,[['50','30']])
})
test('aucun clic pour une simple mise en file, une commande périmée ou un brouillon existant',async()=>{
 for(const change of [{send:false},{send:undefined},{issued:NaN},{issued:Date.now()-90000}]){
   const c=scenario()
   Object.assign(c.row,change)
   assert.equal(await finish(c),'draft')
   assert.equal(c.calls.length,0)
 }
 const c=scenario()
 assert.equal(await finish({...c,result:'present'}),'draft')
 c.rows.set(c.id,{...c.row,send:false})
 assert.equal(await finish(c),'draft')
 assert.equal(c.calls.length,0)
})
test('aucun clic quand le bouton ou le texte ne correspond pas',async()=>{
 for(const state of [{sendPoint:undefined},{focused:false},{text:'autre'}]){
  const c=scenario(),base=c.screen('test')
  assert.equal(await finish({...c,screen:()=>({...base,...state})}),'sendPoint' in state?'send-unavailable':'blocked')
  assert.equal(c.calls.length,0)
 }
})
test('renouvellement continu du même ordre pendant la rédaction',async()=>{
 const c=scenario()
 c.row.issued=Date.now()-45000
 const p={invitationId:c.id,instagramUsername:c.row.user,device:{hardwareId:'OPPO'},message:c.row.text,send:true,sendAuthorizedAt:new Date().toISOString()}
 assert.equal(accept(c.rows,p,'OPPO'),true)
 assert.equal(orderIssue(c.row,c.rows.get(c.id),c.row.issued+65000),null)
 assert.equal(orderIssue(c.row,c.rows.get(c.id),Date.parse(p.sendAuthorizedAt)+60001),'expired')
 assert.equal(await finish(c),'unconfirmed')
 assert.equal(await finish(c),'duplicate')
 assert.equal(c.calls.length,1)
})
test('expiration, révocation, modification et retour en arrière interrompent le brouillon',async()=>{
 for(const change of ['expiration','revocation','text','older']){
   const c=scenario()
   const p={invitationId:c.id,instagramUsername:c.row.user,device:{hardwareId:'OPPO'},message:c.row.text,send:true,sendAuthorizedAt:new Date().toISOString()}
   if(change==='expiration')c.row.issued-=90000
   if(change==='revocation')accept(c.rows,{...p,send:false},'OPPO')
   if(change==='text')accept(c.rows,{...p,message:'autre'},'OPPO')
   if(change==='older')p.sendAuthorizedAt=new Date(c.row.issued-1000).toISOString()
   accept(c.rows,p,'OPPO')
   assert.equal(await finish(c),'draft',change)
   assert.equal(c.calls.length,0)
 }
})
