import {inbox} from './phone-inbox.mjs'
const [serial,mode,port]=process.argv.slice(2)
if(!process.send)throw Error('Lancer agent.mjs')
const receive=inbox(serial,mode,Number(port),payload=>process.send({event:"INVITATION_REPORT",payload}))
process.on('message',receive)
process.on('disconnect',()=>process.exit(0))
