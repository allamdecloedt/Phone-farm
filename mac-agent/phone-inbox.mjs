import {reporter} from './invitation-report.mjs'
import {writeFileSync} from 'node:fs'
import {authorized,finish,orderIssue} from './auto-send.mjs'
import {home,adbBin} from './config.mjs'
import {navigationState,screen,draft} from './oppo-draft.mjs'
import {opener} from './auto-open.mjs'
import {dispatcher,revision} from './phone-dispatch.mjs'
import {createServer} from 'node:http'
import {randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export function accept(rows,p,serial){
  if(!p || p.device?.hardwareId!==serial || typeof p.invitationId!=='string'||!p.invitationId||
     typeof p.instagramUsername!=='string'||!/^@?[a-zA-Z0-9_.]{1,30}$/.test(p.instagramUsername)) return false
  const old=rows.get(p.invitationId)
  const user=p.instagramUsername.replace(/^@/,'').toLowerCase()
  if(old && old.user!==user)return false
  const text=typeof p.message==='string'?p.message:''
  const issued=typeof p.sendAuthorizedAt==='string'?Date.parse(p.sendAuthorizedAt):NaN
  const fresh=!old || (p.send===true && Number.isFinite(issued) &&
    (!old.send || !Number.isFinite(old.issued) || issued>old.issued))
  const next={user,title:typeof p.campaignTitle==='string'?p.campaignTitle.slice(0,100):'',
    text,seen:Date.now(),send:p.send===true,issued}
  // Une interruption des droits invalide le brouillon, même en cas de réactivation.
  const continuous=old && ((!old.send && !next.send) ||
    (authorized(old,next.seen) && authorized(next,next.seen) && issued>=old.issued))
  next.token=revision(continuous?old:null,user,text)
  rows.set(p.invitationId,next)
  if(rows.size>500)rows.delete(rows.keys().next().value)
  return fresh
}
export function inbox(serial,mode,port,emit=()=>{}){
  const reports=reporter(emit)
  const delivery=dispatcher(serial)
  const rows=new Map(),path='/'+randomUUID()
  const url='http://127.0.0.1:'+port+path
  const adb=(...args)=>execFileSync(adbBin,['-s',serial,...args],{timeout:4000,encoding:'utf8'})
  let inboxOpened=false
  let drafting=false
  async function prepare(id,row){
    if(mode!=="draft"||drafting||delivery.busy||delivery.attempted(id))return
    drafting=true
    const record=status=>{
      try{writeFileSync(home+'/last-draft.json',JSON.stringify({time:new Date().toISOString(),status,
        authorizationAgeMs:Date.now()-rows.get(id)?.issued}),{mode:0o600})}
      catch{console.warn('Journal de diagnostic indisponible')}
    }
    record('opening')
    try{
      const valid=()=>{
        const issue=delivery.attempted(id)?'already-attempted':orderIssue(row,rows.get(id))
        if(issue)console.warn('Contrôle du brouillon',issue)
        return !issue
      }
      const result=await draft(row,valid)
      console.log('Brouillon',result)
      if(!row.send){
        if(valid())reports.outcome(id,result==='invalid'?'invalid':'opened')
        record(result)
        return
      }
      const outcome=await finish({id,row,result,rows,delivery,screen,tap:(x,y)=>{
        adb('shell','input','tap',x,y)
      }})
      record(orderIssue(row,rows.get(id)) || (outcome==='draft'?result:outcome))
      if(outcome==='unconfirmed'){
        reports.outcome(id,outcome)
        auto.afterAttempt(id,row)
      }else if(delivery.attempted(id) && outcome==='failed')reports.outcome(id,'uncertain')
      else if(row.send && !delivery.attempted(id) && !orderIssue(row,rows.get(id)))
        auto.skip(id,outcome==='draft'?result:outcome,row)
      if(outcome!=='draft')console.log('Tentative Instagram',outcome)
      else if(row.send)console.log('Aucun clic',orderIssue(row,rows.get(id)) || 'brouillon non créé')
    }catch(e){
      const reason=orderIssue(row,rows.get(id)) || (/^[a-z-]+$/.test(e.message)?e.message:'verification')
      record(reason)
      console.warn('Brouillon interrompu',reason)
      if(!delivery.attempted(id) && !orderIssue(row,rows.get(id)) && ['recipient','screen','field','composer-missing','composer-disabled','not-empty-or-unfocused'].includes(reason))
        auto.skip(id,reason)
      else if(delivery.attempted(id))reports.outcome(id,'uncertain')
      else if(!orderIssue(row,rows.get(id)))auto.skip(id,reason)
    }
    finally{drafting=false}
  }
  const auto=opener({serial,adb,delivery,reports,rows,screen:navigationState,onOpen:prepare,beforeOpen(){
    if(!inboxOpened && ready && mode==='draft'){
      adb('shell','am','start','-W','-a','android.intent.action.VIEW','-d',url)
      inboxOpened=true
    }
  }})
  setInterval(()=>{
    try{
      if(drafting||!ready||!usbReadyAt)return
      const result=auto.tick()
      if(result)console.log('Ouverture Instagram',result)
    }catch{console.warn('Ouverture Instagram indisponible')}
  },5000).unref()
  let usbReadyAt=0,ready=false,timer,wrong=false
  const server=createServer(async(req,res)=>{
    const host='127.0.0.1:'+port
    if(req.url!==path||req.headers.host!==host)return res.writeHead(404).end()
    if(req.method!=='GET')return res.writeHead(405,{Allow:'GET'}).end()
    console.log('Page privée servie',rows.size)
    res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':`default-src 'none'; connect-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'`})
    res.end(`<!doctype html><html lang="fr"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wayo · Invitations</title>
    <style>body{font:16px/1.5 system-ui;background:#f3f5fb;color:#18253f;margin:20px auto;padding:0 16px;max-width:600px}article{background:white;border-radius:16px;padding:18px;margin:14px 0;overflow-wrap:anywhere}p{white-space:pre-wrap}a{color:#4941ce;font-weight:600}small{color:#52617c}</style>
    <strong>WAYO ADS</strong><h2>Invitations reçues · ${rows.size}</h2>
    <small>Historique local sur une heure · Gardez Instagram ouvert pour passer à la prochaine invitation autorisée.  Envoi automatique uniquement sur ordre explicite de Wayo Ads.</small>
    <p><a href="">Actualiser</a></p>${[...rows].map(([id,r])=>`<article><small>${escape(r.title)}</small>
    <h3>@${r.user}</h3><p>${escape(r.text||'Aucun texte reçu pour cette invitation.')}</p>
    ${delivery.attempted(id)?'<p>Tentative enregistrée. Vérifiez Instagram avant toute autre action.</p>':r.send?(authorized(r)?'<p>Ordre reçu. Vérifiez le résultat dans Instagram.</p>':'<p>Autorisation expirée ou invalide. Aucune tentative enregistrée.</p>'):
    '<p>Consultation uniquement. Aucun envoi autorisé.</p>'}
    <a rel="noreferrer" href="https://www.instagram.com/${r.user}/">Voir le profil Instagram</a></article>`).join('')}
    </html>`)
  })
  server.on('error',e=>{console.error('Page USB',e.code);process.exit(1)})
  server.listen(port,'127.0.0.1',()=>{ready=true})
  setInterval(()=>{for(const [id,r] of rows)if(Date.now()-r.seen>3600000)rows.delete(id)},60000).unref()
  function prepareUsb(){
    try {
      if(!ready)return
      const addr='tcp:'+port
      if(!adb('reverse','--list').split('\n').some(line=>line.trim().endsWith(' '+addr+' '+addr)))
        adb('reverse','--no-rebind',addr,addr)
      if(mode==='inbox' && !inboxOpened){
        adb('shell','am','start','-a','android.intent.action.VIEW','-d',url)
        inboxOpened=true
      }
      usbReadyAt=Date.now()
      console.log('File USB prête',rows.size,'sans texte',[...rows.values()].filter(r=>!r.text).length)
    }catch(e){console.error('File USB indisponible',e.status)}
  }
  return p=>{
    if(p?.device?.hardwareId!==serial){if(!wrong)console.warn('Appareil différent');wrong=true;return}
    if(reports.settled(p.invitationId))return
    const fresh=accept(rows,p,serial)
    if(fresh && !delivery.attempted(p.invitationId))reports.received(p.invitationId)
    if(fresh && mode==="draft")auto.queue(p.invitationId)
    if((fresh||!usbReadyAt)&&rows.size&&Date.now()-usbReadyAt>60000&&!timer)
      timer=setTimeout(()=>{timer=null;prepareUsb()},1500)
  }
}
