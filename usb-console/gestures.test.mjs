import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import test from 'node:test'
import assert from 'node:assert/strict'
import {setTimeout as wait} from 'node:timers/promises'
const source=readFileSync(new URL('app.js',import.meta.url),'utf8')
function fixture(mockChannel=null){
 const actions=[],control={checked:true}
 const img={width:590,height:1280,naturalWidth:1080,naturalHeight:2340,clientHeight:585,complete:true,addEventListener(k,f){this[k]=f},setPointerCapture(){},getBoundingClientRect(){return {left:0,top:0,width:270,height:585}}}
 runInNewContext(source.slice(source.indexOf('let fast='),source.indexOf('\n}\nif(location.hash'))+';fast=mockChannel',{mockChannel,
 img,viewer:{open:true},$:()=>control,window:{addEventListener(){}},document:{hidden:false},session:1,device:'mock',streaming:true,tapping:false,performance,
 setTimeout,clearTimeout,showFrame(){},headers:{},fetch:async(_,o)=>{actions.push(JSON.parse(o.body));return {ok:true}}})
 return {actions,img,control}
}
test('molette et trackpad, deux directions et contrôle désactivé',async()=>{
 const {img,actions,control}=fixture()
 const wheel=deltaY=>img.wheel({deltaY,preventDefault(){}})
 wheel(10);wheel(30);wheel(80);await wait(90);wheel(-125);await wait(90)
 control.checked=false;wheel(100);await wait(90)
 assert.equal(actions.length,2);assert.ok(actions.every(a=>a.action==='swipe'))
 assert.ok(actions[0].y>actions[0].y2);assert.ok(actions[1].y<actions[1].y2)
})
test('glisser sans toucher, annuler et cliquer',async()=>{
 const {img,actions}=fixture()
 const e={clientX:100,clientY:400,pointerId:1,isPrimary:true,button:0,preventDefault(){}}
 img.onpointerdown(e);img.onpointerup({...e,clientY:100});await wait(1)
 img.onpointerdown(e);img.onpointermove({...e,clientY:170});img.onpointerup(e)
 img.onpointerdown(e);img.onpointercancel(e);img.onpointerup(e)
 img.onpointerdown(e);img.onpointerup(e)
 assert.deepEqual(actions.map(a=>a.action),['swipe','tap'])
 assert.equal(actions[0].y2,400);assert.equal(actions[0].y,1600)
})
import {pointerChannel,packet,clipboard,key,text} from './pointer.mjs'
test('canal direct, mouvements avant relâchement et coordonnées vidéo',()=>{
 const packets=[]
 const {img,control,actions}=fixture(pointerChannel(b=>packets.push(b)))
 const e={clientX:135,clientY:292.5,pointerId:1,isPrimary:true,button:0,preventDefault(){}}
 img.onpointerdown(e);img.onpointermove({...e,clientY:200})
 assert.deepEqual(packets.map(b=>b[1]),[0,2])
 assert.equal(packets[0].readUInt32BE(10),295)
 assert.equal(packets[0].readUInt32BE(14),640)
 img.onpointerup(e)
 img.wheel({...e,deltaY:70});img.wheel({...e,deltaY:-70})
 assert.equal(packets[2][1],1)
 assert.equal(packets[3].readInt16BE(15),-2048)
 assert.equal(packets[4].readInt16BE(15),2048)
 img.onpointerdown(e);img.onpointercancel(e)
 assert.equal(packets.at(-1)[1],3)
 control.checked=false
 img.onpointerdown(e);img.wheel({...e,deltaY:70})
 assert.equal(packets.length,7);assert.equal(actions.length,0)
})
test('rejet des gestes hors écran et inconnus',()=>{
 const base={x:1,y:1,w:10,h:10,kind:'down'}
 for(const bad of [{x:-1},{y:10},{kind:'shell'},{kind:'scroll',amount:NaN}])assert.equal(packet({...base,...bad}),undefined)
})
test('coller : paquet presse-papiers sur le canal direct',()=>{
 const packets=[]
 const channel=pointerChannel(b=>packets.push(b))
 channel({kind:'paste',text:'Bonjour ✓'})
 channel({kind:'paste',text:''})
 assert.equal(packets.length,1)
 const b=packets[0],utf8=Buffer.from('Bonjour ✓','utf8')
 assert.equal(b[0],9);assert.equal(b[9],1)
 assert.equal(b.readUInt32BE(10),utf8.length)
 assert.equal(b.toString('utf8',14),'Bonjour ✓')
 assert.ok(b.readBigUInt64BE(1)>0n)
 assert.equal(clipboard('',true),undefined)
 assert.equal(clipboard(42,true),undefined)
 assert.equal(clipboard('x'.repeat(262131),true),undefined)
})
test('clavier : paquets keycode et texte sur le canal direct',()=>{
 const packets=[]
 const channel=pointerChannel(b=>packets.push(b))
 channel({kind:'text',text:'hello'})
 channel({kind:'key',action:0,keycode:66})
 channel({kind:'key',action:1,keycode:66})
 assert.equal(packets.length,3)
 const t=packets[0]
 assert.equal(t[0],1);assert.equal(t.readUInt32BE(1),5);assert.equal(t.toString('utf8',5),'hello')
 const down=packets[1]
 assert.equal(down[0],0);assert.equal(down[1],0);assert.equal(down.readUInt32BE(2),66)
 assert.equal(packets[2][1],1)
 assert.equal(key({action:2,keycode:66}),undefined)
 assert.equal(key({action:0,keycode:-1}),undefined)
 assert.equal(text(''),undefined)
 assert.equal(text('x'.repeat(301)),undefined)
})
