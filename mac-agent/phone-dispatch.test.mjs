import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {dispatcher} from './phone-dispatch.mjs'
import {accept} from './phone-inbox.mjs'
test('cible, répétitions, contenu et réservation persistante',async()=>{
 const rows=new Map()
 const p={device:{hardwareId:'OPPO'},instagramUsername:'test',invitationId:'one',message:'Été 👋  '}
 assert.equal(accept(rows,p,'OTHER'),false)
 assert.equal(accept(rows,p,'OPPO'),true)
 const r=rows.get('one')
 assert.equal(accept(rows,p,'OPPO'),false)
 assert.equal(rows.get('one').token,r.token)
 assert.equal(r.text,p.message)
 accept(rows,{...p,message:'Nouveau contenu'},'OPPO')
 const next=rows.get('one')
 const dir=mkdtempSync(join(tmpdir(),'wayo-'))
 let count=0
 const exec=async()=>{count++;return 'unconfirmed'}
 const d=dispatcher('OPPO',dir)
 assert.equal(await d.reserve('one',next,next.token,exec),'expired')
 assert.equal(count,0)
 assert.equal(d.attempted('one'),false)
 next.send=true
 assert.equal(await d.reserve('one',next,r.token,exec),'expired')
 const attempt=d.reserve('one',next,next.token,exec)
 assert.equal(await d.reserve('one',next,next.token,exec),'busy')
 assert.equal(await attempt,'unconfirmed')
 assert.equal(await dispatcher('OPPO',dir).reserve('one',next,next.token,exec),'duplicate')
 assert.equal(count,1)
})
