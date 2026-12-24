import {readFileSync,writeFileSync,renameSync} from 'node:fs'
import {join} from 'node:path'
import {createInterface} from 'node:readline/promises'
import {stdin,stdout} from 'node:process'
import {execFileSync} from 'node:child_process'
import {home,adbBin,validate} from './config.mjs'
const file=join(home,'config.json')
const cfg=JSON.parse(readFileSync(file,'utf8'))
const rl=createInterface({input:stdin,output:stdout})
try{
  if(!cfg.agentId)cfg.agentId=(await rl.question('Identifiant de ce Mac dans Wayo Ads : ')).trim()
  if(!cfg.name)cfg.name=(await rl.question('Nom de la ferme : ')).trim()
  const rows=execFileSync(adbBin,['devices','-l'],{encoding:'utf8'}).split(/\r?\n/)
  for(const row of rows){
    if(!/^\S+\s+device\s+.*\busb:\S+/.test(row))continue
    const serial=row.split(/\s+/)[0]
    if(cfg.devices.some(d=>d.serial===serial))continue
    console.log(row)
    const place=await rl.question('Hub et port physique (ex. 2 5), Entrée pour ignorer : ')
    if(!place.trim())continue
    const [hub,slot]=place.trim().split(/\s+/).map(Number)
    cfg.devices.push({serial,hub,slot,mode:'inventory'})
  }
  validate(cfg)
  writeFileSync(file+'.new',JSON.stringify(cfg,null,2)+'\n',{mode:0o600,flag:'wx'})
  renameSync(file+'.new',file)
  console.log('Appareils configurés',cfg.devices.length)
}finally{rl.close()}
