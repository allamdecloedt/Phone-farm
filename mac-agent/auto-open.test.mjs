import {opener} from './auto-open.mjs'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
test('ouverture ciblée, verrouillage, doublons et retour accueil',()=>{
 const dir=mkdtempSync(join(tmpdir(),'wayo-open-'))
 const rows=new Map(['a','b','c','d'].map(user=>[user,{user,text:'Bonjour !',seen:Date.now()}]))
 let state='showing=true',now=Date.now()
 const home='mWakefulness=Awake\n showing=false\nmCurrentFocus=Window{0 u0 com.oppo.launcher/Launcher}'
 const calls=[]
 const delivery={busy:false,attempted:id=>id==='c'}
 const cfg={dir,serial:'OPPO',rows,delivery,adb:(...args)=>{
   if(args[0]==='get-devpath')return 'usb:1'
   if(args[1]==='am'){calls.push(args);return 'Status: ok'}
   return state
 }}
 const a=opener(cfg)
 a.queue('a');a.queue('a');a.queue('b');a.tick(now)
 assert.equal(calls.length,0)
 state=home;delivery.busy=true;a.tick(now);assert.equal(calls.length,0)
 delivery.busy=false;assert.equal(a.tick(now),'opened')
 state=home.replace('com.oppo.launcher','com.instagram.android')
 a.tick(now+20000);assert.equal(calls.length,1)
 state=home;a.tick(now+25000);assert.equal(calls.length,2)
 const b=opener(cfg);rows.get('d').user='bad/route'
 for(const id of rows.keys())b.queue(id)
 b.tick(now+30000)
 assert.deepEqual(calls.map(c=>c[7]),['https://ig.me/m/a','https://ig.me/m/b'])
 assert.ok(calls.every(c=>c.at(-1)==='com.instagram.android'&&!c.includes('input')))
})
test('les ordres expirés ne prennent pas la place des ordres valides',()=>{
 const now=Date.now()
 const rows=new Map(['manual','old','new'].map(user=>[user,{user,text:'Bonjour test',seen:now,send:user!=='manual',issued:now-(user==='old'?213173:0)}]))
 const launched=[]
 const a=opener({serial:'OPPO',delivery:{attempted:()=>false},rows,
   dir:mkdtempSync(join(tmpdir(),'wayo-test-')),adb:(...args)=>{
     if(args[0]==='get-devpath')return 'usb:1'
     if(args[1]==='am'){launched.push(args[7]);return 'Status: ok'}
     return 'mWakefulness=Awake\n showing=false\nmCurrentFocus=Window{0 u0 com.oppo.launcher/Launcher}'
   }})
 for(const id of rows.keys())a.queue(id)
 assert.equal(a.tick(now),'opened')
 assert.deepEqual(launched,['https://ig.me/m/new'])
})
test('enchaîne directement après une tentative, sans quitter un brouillon ou une autre conversation',()=>{
 const now=Date.now(),rows=new Map(['a','b','c'].map(user=>[user,{user,token:user,text:'Test',seen:now,send:true,issued:now}]))
 const attempted=new Set(),calls=[]
 let app='com.oppo.launcher',user='a',empty=false
 const a=opener({dir:mkdtempSync(join(tmpdir(),'wayo-chain-')),serial:'OPPO',rows,
   delivery:{attempted:id=>attempted.has(id)},screen:expected=>{
     if(user!==expected)throw Error('recipient')
     return {empty}
   },adb:(...args)=>{
     if(args[0]==='get-devpath')return 'usb:1'
     if(args[1]==='am'){calls.push(args[7]);return 'Status: ok'}
     return 'mWakefulness=Awake\n showing=false\nmCurrentFocus=Window{0 u0 '+app+'/Activity}'
   }})
 for(const id of rows.keys())a.queue(id)
 assert.equal(a.tick(now),'opened')
 app='com.instagram.android'
 attempted.add('a');a.afterAttempt('a',rows.get('a'))
 a.tick(now+16000)
 assert.equal(calls.length,1)
 empty=true;user='other';a.tick(now+17000)
 assert.equal(calls.length,1)
 user='a';assert.equal(a.tick(now+20000),'opened')
 a.tick(now+40000)
 assert.deepEqual(calls,['https://ig.me/m/a','https://ig.me/m/b'])
})
test('redémarrage avec un ordre déjà traité et un nouveau, sans retour accueil',()=>{
 const now=Date.now(),dir=mkdtempSync(join(tmpdir(),'wayo-restart-'))
 const rows=new Map(['a','b','c'].map(user=>[user,{user,text:'Test',seen:now,send:true,issued:now}]))
 const attempted=new Set(),calls=[]
 let app='com.oppo.launcher'
 const cfg={dir,serial:'OPPO',rows,delivery:{attempted:id=>attempted.has(id),attemptedAt:()=>now},
   screen:user=>({empty:user==='a'}),adb:(...args)=>{
     if(args[0]==='get-devpath')return 'usb:1'
     if(args[1]==='am'){calls.push(args[7]);return 'Status: ok'}
     return 'mWakefulness=Awake\n showing=false\nmCurrentFocus=Window{0 u0 '+app+'/Activity}'
   }}
 const first=opener(cfg)
 first.queue('a');first.tick(now)
 attempted.add('a')
 app='com.instagram.android'
 rows.get('a').issued=rows.get('b').issued=now-434000
 const next=opener(cfg)
 for(const id of rows.keys())next.queue(id)
 assert.equal(next.tick(now),'opened')
 assert.deepEqual(calls,['https://ig.me/m/a','https://ig.me/m/c'])
})
import {navigationState} from './oppo-draft.mjs'
test('boîte de réception Instagram sans retour à l’accueil, sans conversation précédente',()=>{
 const node=id=>`<node package="com.instagram.android" resource-id="com.instagram.android:id/${id}" selected="true"/>`
 const inbox=['direct_inbox_action_bar','direct_tab','list_container'].map(node).join('')
 let xml=inbox
 const now=Date.now(),calls=[]
 const rows=new Map([['a',{user:'a',text:'Bonjour test',send:true,issued:now,seen:now}]])
 const agent=opener({serial:'OPPO',rows,dir:mkdtempSync(join(tmpdir(),'wayo-inbox-')),delivery:{attempted:()=>false},
  screen:previous=>navigationState(previous,xml),
  adb:(...args)=>{
   if(args[0]==='get-devpath')return 'usb:1'
   if(args[1]==='am'){calls.push(args[7]);return 'Status: ok'}
   return 'mWakefulness=Awake\n showing=false\nmCurrentFocus=Window{0 u0 com.instagram.android/Activity}'
  }})
 agent.queue('a')
 for(xml of [inbox+node('row_thread_composer_edittext'),inbox+'<node class="android.app.Dialog"/>',inbox+'<node class="android.widget.EditText"/>',inbox.replaceAll('true','false'),'']){
   agent.tick(now)
   assert.equal(calls.length,0)
 }
 xml=inbox
 assert.equal(agent.tick(now),'opened')
 assert.deepEqual(calls,['https://ig.me/m/a'])
})
test('ouverture sans tentative, reprise unique par nouvelle autorisation valide',()=>{
 const now=Date.now()
 const dir=mkdtempSync(join(tmpdir(),'wayo-renew-'))
 const row={user:'test',text:'Bonjour',seen:now}
 const rows=new Map([['a',row]])
 let attempted=false
 const cfg={serial:'OPPO',rows,dir,delivery:{attempted:()=>attempted},
   adb:(cmd,arg)=>cmd==='get-devpath'?'usb:1':arg==='am'?'Status: ok':
     'mWakefulness=Awake\n showing=false\nmCurrentFocus=Window{0 u0 com.oppo.launcher/Launcher}'}
 function run(time=now){
   const a=opener(cfg)
   a.queue('a')
   return a.tick(time)
 }
 assert.equal(run(now-120000),'opened')
 assert.equal(run(),undefined)
 row.send=true
 row.issued=now-70000
 assert.equal(run(),undefined)
 row.issued=now
 assert.equal(run(),'opened')
 assert.equal(run(),undefined)
 attempted=true
 row.issued=now+1
 assert.equal(run(),undefined)
})
test('lien direct depuis une autre application puis Instagram, ordre récent en priorité',()=>{
 const now=Date.now(),calls=[]
 const rows=new Map(['old','new'].map(user=>[user,{user,send:true,text:'Test',seen:now,issued:now-(user==='old'?35000:0)}]))
 let app='com.android.systemui',awake='Awake'
 const a=opener({dir:mkdtempSync(join(tmpdir(),'wayo-link-')),serial:'OPPO',rows,
  delivery:{attempted:()=>false},screen:()=>navigationState(null,'<node package="com.instagram.android" resource-id="com.instagram.android:id/feed_tab"/>'),
  beforeOpen:()=>assert.fail(),adb:(...args)=>{
    if(args[0]==='get-devpath')return 'usb:1'
    if(args[1]==='am'){calls.push(args[7]);return 'Status: ok'}
    return 'mWakefulness='+awake+'\n showing=false\nmCurrentFocus=Window{0 u0 '+app+'/ModalActivity}'
  }})
 for(const id of rows.keys())a.queue(id)
 a.tick(now)
 app='com.android.chrome';awake='Asleep';a.tick(now)
 assert.equal(calls.length,0)
 awake='Awake';assert.equal(a.tick(now),'opened')
 app='com.instagram.android';assert.equal(a.tick(now+16000),'opened')
 assert.deepEqual(calls,['https://ig.me/m/new','https://ig.me/m/old'])
})
test('destinataire inconnu, renouvellement pendant le contrôle, suite et redémarrage',()=>{
 const now=Date.now(),calls=[]
 const rows=new Map(['a','b','c'].map(user=>[user,{user,send:true,text:'test',seen:now,issued:now}]))
 const xml='<node package="com.instagram.android" resource-id="com.instagram.android:id/header_title" text="Nom affiché"/><node package="com.instagram.android" resource-id="com.instagram.android:id/row_thread_composer_edittext" enabled="true" class="android.widget.EditText" bounds="[1,2][10,30]" focused="false" text="Votre message…"/>'
 const cfg={dir:mkdtempSync(join(tmpdir(),'wayo-recover-')),serial:'OPPO',rows,delivery:{attempted:()=>false},
 screen:(previous,_,recovering)=>navigationState(previous,xml,recovering),
 adb:(...args)=>{
  if(args[0]==='get-devpath')return 'usb:1'
  if(args[1]==='am'){calls.push(args[7]);return 'Status: ok'}
  return 'mWakefulness=Awake\n showing=false\nmCurrentFocus=Window{0 u0 com.instagram.android/ModalActivity}'
 }}
 const a=opener(cfg)
 rows.get('a').issued=now-10000; a.queue('a');a.queue('b');a.tick(now-10000)
 rows.get('a').issued=now+1
 a.queue('a');a.skip('a','recipient');a.queue('a')
 a.tick(now+16000)
 const b=opener(cfg)
 b.queue('a');b.queue('c');b.tick(now+32000)
 assert.deepEqual(calls,['https://ig.me/m/a','https://ig.me/m/b','https://ig.me/m/c'])
 const occupied=xml.replace('Votre message…','brouillon')
 assert.ok(!navigationState(null,occupied).canNavigate)
 assert.ok(navigationState(null,occupied,true).canNavigate)
 assert.ok(!navigationState(null,occupied.replace('focused="false"','focused="true"'),true).canNavigate)
})
