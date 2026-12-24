import test from 'node:test'
import assert from 'node:assert/strict'
import {validate} from './config.mjs'
import {inventory,target} from './agent.mjs'
const devices=Array.from({length:30},(_,i)=>({serial:'device'+i,hub:1+Math.floor(i/10),slot:i%10+1,mode:'inbox'}))
const c={agentId:'farm-2',name:'Test',url:'wss://wayomatching.wayo.agency:8443/ws',maxDevices:30,devices}
test('30 appareils, doublons USB, hors ligne et autres Mac',()=>{
 validate(c)
 const rows=devices.map(d=>d.serial+' device usb:1')
 const listed=inventory([...rows,rows[0],'other device usb:3'].join('\n'),devices)
 assert.equal(listed.length,30)
 assert.equal(inventory('device1 offline usb:1\ndevice2 unauthorized usb:2\ndevice3 device transport_id:5',devices).length,0)
})
test('identité, sélection du téléphone et mode inventaire',()=>{
 const msg={version:1,event:'INVITATION_DISPATCH',payload:{invitationId:'a',device:{hardwareId:'device1'}}}
 const online=new Set(['device1'])
 assert.equal(target(msg,c,online),devices[1])
 assert.equal(target({...msg,agentId:'another'},c,online),undefined)
 assert.equal(target(msg,c,new Set()),undefined)
 assert.equal(target(msg,{...c,devices:[{...devices[1],mode:'inventory'}]},online),undefined)
})
test('refus des mauvaises configurations',()=>{
 for(const change of [{maxDevices:31},{devices:[]},{url:'ws://localhost'},{devices:[devices[0],devices[0]]},{devices:[devices[1],{...devices[0],slot:2}]},{devices:[{...devices[0],mode:'send'}]}])
  assert.throws(()=>validate({...c,...change}))
})
