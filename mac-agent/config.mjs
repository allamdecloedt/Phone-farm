import {homedir} from 'node:os'
import {resolve,join} from 'node:path'
import {readFileSync,lstatSync} from 'node:fs'
import {X509Certificate,createPrivateKey} from 'node:crypto'
import {rootCertificates} from 'node:tls'

export const home=resolve(process.env.WAYO_HOME||join(homedir(),'Library/Application Support/WayoPhoneFarm'))
export const bin=process.env.WAYO_BREW_PREFIX||'/opt/homebrew'
export const adbBin=join(bin,'bin/adb')
export function validate(c){
  if(typeof c?.agentId!=='string'||!/^[-a-zA-Z0-9_]{1,64}$/.test(c.agentId)||typeof c.name!=='string'||!c.name.trim())
    throw Error('Renseignez agentId et name dans config.json')
  const url=new URL(c.url)
  if(url.protocol!=='wss:'||url.hostname!=='wayomatching.wayo.agency'||!['','8443'].includes(url.port)||url.pathname!=='/ws'||url.username||url.password||url.search||url.hash)
    throw Error('URL WSS non autorisée')
  if(!Number.isInteger(c.maxDevices)||c.maxDevices<1||c.maxDevices>30||!Array.isArray(c.devices)||!c.devices.length||c.devices.length>c.maxDevices)
    throw Error('Configurez 1 à 30 appareils autorisés')
  const ids=new Set(),slots=new Set()
  for(const d of c.devices){
    if(typeof d?.serial!=='string'||!/^[-_a-zA-Z0-9]{1,100}$/.test(d.serial)||ids.has(d.serial)||
       !Number.isInteger(d.hub)||d.hub<1||d.hub>3||!Number.isInteger(d.slot)||d.slot<1||d.slot>10||
       slots.has(d.hub+':'+d.slot)||!['inventory','inbox','draft'].includes(d.mode))
      throw Error('Vérifiez les séries, les modes et les emplacements uniques')
    ids.add(d.serial);slots.add(d.hub+':'+d.slot)
  }
  return c
}
export function config(){
  return validate(JSON.parse(readFileSync(join(home,'config.json'),'utf8')))
}
export function credentials(dir=join(home,'certs')){
  function read(name){
    const path=join(dir,name)
    const st=lstatSync(path)
    if(!st.isFile()||st.uid!==process.getuid()||(name==='agent.key'&&(st.mode&0o077)))throw Error('Permissions incorrectes '+name)
    return readFileSync(path)
  }
  const cert=read('agent.crt'),key=read('agent.key'),ca=read('ca.pem')
  const x=new X509Certificate(cert)
  if(!x.checkPrivateKey(createPrivateKey(key)))throw Error('Clé incompatible')
  if(Date.now()<Date.parse(x.validFrom)||Date.now()>=Date.parse(x.validTo))throw Error('Certificat hors validité')
  new X509Certificate(ca)
  console.log('Empreinte Super Admin',x.fingerprint256.replaceAll(':','').toLowerCase(),'expiration',x.validTo)
  return {cert,key,ca:[...rootCertificates,ca],rejectUnauthorized:true,minVersion:'TLSv1.2'}
}
