import {home} from './config.mjs'
import {createHash,randomUUID} from 'node:crypto'
import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
export function revision(previous,user,text){
  return previous && previous.user===user && previous.text===text ? previous.token : randomUUID()
}
export function dispatcher(serial,dir=join(home,'attempts')){
  mkdirSync(dir,{recursive:true,mode:0o700})
  const marker=id=>join(dir,createHash('sha256').update(id).digest('hex'))
  let busy=false
  return {
    get busy(){return busy},
    attempted:id=>existsSync(marker(id)),
    attemptedAt(id){
      try{return Date.parse(readFileSync(marker(id),'utf8'))}
      catch{return NaN}
    },
    async reserve(id,row,token,action){
      if(row?.send!==true || !token || token!==row.token || !row.text.trim() || Date.now()-row.seen>3600000)return 'expired'
      if(busy)return 'busy'
      if(existsSync(marker(id)))return 'duplicate'
      try{writeFileSync(marker(id),new Date().toISOString(),{flag:'wx',mode:0o600})}
      catch(e){return e.code==='EEXIST'?'duplicate':'failed'}
      busy=true
      try{return await action(row,serial)}
      catch{return 'failed'}
      finally{busy=false}
    }
  }
}
