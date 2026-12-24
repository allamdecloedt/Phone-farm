import {authorized} from './auto-send.mjs'
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {home} from './config.mjs'
import {join} from 'node:path'

export function opener({serial,adb,delivery,rows,screen,reports,beforeOpen=()=>{},onOpen=()=>{},dir=join(home,'opened')}){
  mkdirSync(dir,{recursive:true,mode:0o700})
  const mark=id=>join(dir,createHash('sha256').update(JSON.stringify([serial,id])).digest('hex'))
  function openingSlot(id,row){
    const path=mark(id)
    if(!existsSync(path))return path
    if(!row?.send || !Number.isFinite(row.issued))return null
    // Le même ordre peut être daté jusqu'à cinq secondes dans le futur.
    let opened
    try{opened=Date.parse(readFileSync(path,'utf8'))}catch{return null}
    if(!(row.issued>opened+5000))return null
    const renewal=path+'.'+row.issued
    return existsSync(renewal)?null:renewal
  }
  const pending=new Set()
  let recovering=false
  function skip(id,reason,verifiedRow){
    pending.delete(id)
    recovering=reason==='send-unavailable' && verifiedRow ? verifiedRow : true
    reports?.outcome(id,reason)
    console.warn('Invitation ignorée',reason)
    try{writeFileSync(mark(id)+'.skip',JSON.stringify({reason,until:Date.now()+3600000}),{mode:0o600})}
    catch{console.warn('Échec de sauvegarde du report')}
  }
  function skipped(id){
    const path=mark(id)+'.skip'
    if(!existsSync(path))return false
    try{return JSON.parse(readFileSync(path,'utf8')).until>Date.now()}catch{return true}
  }
  let resumeAt=0
  let last=0
  let previous=null
  let recoveredAt=0
  function afterAttempt(id,row){
    resumeAt=Date.now()+4000
    if(delivery.attempted(id)&&rows.get(id)?.token===row.token)previous=row.user
  }
  function queue(id){
    if(delivery.attempted(id)){
      // Après redémarrage, le serveur peut rejouer les invitations de la session.
      // Cette information sert à reconnaître la conversation, jamais à autoriser un envoi.
      const at=delivery.attemptedAt?.(id)
      const row=rows.get(id)
      if(!last && row && existsSync(mark(id)) && at>recoveredAt && at<=Date.now() && Date.now()-at<3600000){
        previous=row.user
        recoveredAt=at
        console.log('Conversation précédente retrouvée, contrôle écran requis')
      }
      return
    }
    if(!skipped(id)&&openingSlot(id,rows.get(id)))pending.add(id)
  }
  function tick(now=Date.now()){
    if(now<resumeAt||!pending.size||delivery.busy||now-last<15000)return
    const priority=id=>{
      const row=rows.get(id)
      if(!row?.send)return 2
      return now-row.issued>30000?1:0
    }
    for(const id of [...pending].sort((a,b)=>priority(a)-priority(b))){
      const row=rows.get(id)
      const slot=openingSlot(id,row)
      if(!row||reports?.settled(id)||now-row.seen>3600000||delivery.attempted(id)||!slot){
        pending.delete(id)
        continue
      }
      if(row.send && !authorized(row,now)){
        console.log('Autorisation hors délai ou invalide, âge (s)',Math.floor((now-row.issued)/1000))
        pending.delete(id)
        continue
      }
      if(!/^[a-z0-9_][a-z0-9_.]{0,29}$/.test(row.user)||(row.send&&!row.text.trim())||Buffer.byteLength(row.text)>1000)continue
      if(!adb('get-devpath').trim().startsWith('usb:'))return
      const state=adb('shell','dumpsys power | grep mWakefulness=; dumpsys window policy | grep "showing="; dumpsys window | grep mCurrentFocus')
      if(!/mWakefulness=Awake\b/.test(state)||!/^\s*showing=false\s*$/m.test(state)||/showing=true/.test(state))return
      const home=/mCurrentFocus=.*\scom\.oppo\.launcher\//.test(state)
      if(!home){
        const app=state.match(/mCurrentFocus=.*?\s([\w.]+)\//)?.[1]
        if(!row.send||!app||/^(android|com\.android\.(systemui|permissioncontroller|packageinstaller)|com\.google\.android\.permissioncontroller)$/.test(app))return
        if(app==='com.instagram.android'){
          try{
            const current=screen(previous,undefined,recovering)
            if(!current.inbox&&!current.canNavigate&&(!previous||!current.empty||current.sendPoint))return
          }catch{return 'screen-unavailable'}
        }
      }
      if(row.send&&!authorized(row,Date.now()))continue
      writeFileSync(slot,new Date(now).toISOString(),{flag:'wx',mode:0o600})
      pending.delete(id)
      last=now
      recovering=false
      previous=null
      if(home&&!row.send)beforeOpen()
      reports?.processing(id)
      let output
      try{output=adb('shell','am','start','-W','-a','android.intent.action.VIEW','-d','https://ig.me/m/'+row.user,'-p','com.instagram.android')}
      catch{skip(id,'screen');return 'unverified'}
      if(!/Status: ok/.test(output)){skip(id,'unverified');return 'unverified'}
      onOpen(id,row)
      return 'opened'
    }
  }
  return {queue,tick,afterAttempt,skip}
}
