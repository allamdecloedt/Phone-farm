import test from 'node:test'
import assert from 'node:assert/strict'
import {inspect} from './oppo-draft.mjs'
const xml=(text,user='test  ')=>`<node package="com.instagram.android" resource-id="com.instagram.android:id/header_title" text="${user}"/><node package="com.instagram.android" resource-id="com.instagram.android:id/row_thread_composer_edittext" class="android.widget.EditText" enabled="true" bounds="[10,20][30,40]" focused="true" text="${text}"/>`
test('libellé ColorOS et espaces insécables',()=>assert.equal(inspect(xml('Votre message…'),'test').empty,true))
test('brouillon Unicode préservé',()=>{
 const r=inspect(xml('Été &amp; café 👋'),'test')
 assert.equal(r.empty,false)
 assert.equal(r.text,'Été & café 👋')
})
test('mauvais destinataire, champ ambigu ou bouton actif',()=>{
 assert.throws(()=>inspect(xml('','autre'),'test'))
 assert.throws(()=>inspect(xml('')+xml(''),'test'))
 assert.equal(inspect(xml('Votre message…')+'id/row_thread_composer_send_button','test').empty,false)
})
import {waitForRecipient} from './oppo-draft.mjs'
test('ancienne conversation puis bonne conversation après chargement',async()=>{
 const views=[xml('','autre'),'<hierarchy/>',xml('Votre message…')]
 const result=await waitForRecipient(()=>inspect(views.shift(),'test'),()=>true,async()=>{})
 assert.equal(result.empty,true)
 assert.equal(views.length,0)
})
test('refus si le destinataire ne correspond jamais',async()=>{
 let calls=0
 await assert.rejects(waitForRecipient(()=>{calls++;return inspect(xml('','autre'),'test')},()=>true,async()=>{}),/recipient/)
 assert.equal(calls,4)
})
test('expiration pendant le chargement et protection du brouillon existant',async()=>{
 let valid=true
 await assert.rejects(waitForRecipient(()=>{valid=false;return inspect(xml(''),'test')},()=>valid),/expired/)
 const r=await waitForRecipient(()=>inspect(xml('texte existant'),'test'),()=>true)
 assert.equal(r.empty,false)
})

import {navigationState} from './oppo-draft.mjs'
test('OPPO, bouton désactivé avec icône et libellé de champ vide',()=>{
 const button='<node package="com.instagram.android" resource-id="com.instagram.android:id/row_thread_composer_send_button_container" enabled="false"/><node package="com.instagram.android" resource-id="com.instagram.android:id/row_thread_composer_send_button_icon" enabled="true"/>'
 const view=xml('Votre message…').replace('focused="true"','focused="false"')+button
 assert.equal(inspect(view,'test').empty,true)
 assert.equal(navigationState('autre',view).canNavigate,true)
 assert.throws(()=>inspect(view,'autre'),/recipient/)
 assert.equal(inspect(xml('ancien texte')+button,'test').empty,false)
 assert.equal(inspect(xml('')+button+button,'test').empty,false)
 assert.equal(inspect(xml('')+button.replace('enabled="false"','enabled="true"'),'test').empty,false)
 assert.ok(!navigationState(null,view.replace('Votre message…','texte privé')).canNavigate)
})

test('conversation sans champ ou désactivée, aucun clic et navigation possible',async()=>{
 const header='<node package="com.instagram.android" resource-id="com.instagram.android:id/header_title" text="test"/>'
 const disabled=xml('').replace('enabled="true"','enabled="false"').replace('focused="true"','focused="false"')
 for(const [view,reason] of [[header,'composer-missing'],[disabled,'composer-disabled']]){
  let reads=0
  await assert.rejects(waitForRecipient(()=>{reads++;return inspect(view,'test')},()=>true,async()=>{}),{message:reason})
  assert.equal(reads,4)
  assert.ok(navigationState(null,view,true).canNavigate)
  assert.ok(!navigationState(null,view+'<node class="android.app.Dialog"/>',true).canNavigate)
 }
})
test('bouton absent, quitter seulement le brouillon actif vérifié sans le modifier',()=>{
 const row={user:'test',text:'Bonjour'}
 assert.ok(navigationState(null,xml('Bonjour'),row).canNavigate)
 assert.ok(!navigationState(null,xml('modifié'),row).canNavigate)
 assert.throws(()=>navigationState(null,xml('Bonjour','autre'),row),/recipient/)
})
