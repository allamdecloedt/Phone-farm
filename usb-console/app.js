import {stream} from './video.js'
const $=id=>document.getElementById(id), headers={'X-Wayo-Local':document.querySelector('meta[name=token]').content}
const paths={
 grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 phone:'M8 2h8q2 0 2 2v16q0 2-2 2H8q-2 0-2-2V4q0-2 2-2 M11 19h2',
 check:'M9 12l2 2 4-5 M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
 alert:'M12 8v5m0 3v.3 M10 4 2 18q-1 2 2 2h16q3 0 2-2L14 4q-2-3-4 0',
 screen:'M3 4h18v13H3z M12 17v4 M8 21h8',
 refresh:'M21 4v6h-6 M20 9a8.5 8.5 0 1 0 0 7',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M15 15l6 6',
 close:'M6 6l12 12 M18 6 6 18',expand:'M9 4H4v5 M15 4h5v5 M4 15v5h5 M20 15v5h-5',
 sun:'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19 M19 5l-1.5 1.5m-11 11L5 19',
 lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 15v2',
 moon:'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11',
 clipboard:'M9 3h6v3H9z M7 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2'
}
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[k]+'"/></svg>'
for(const el of document.querySelectorAll('[data-icon]'))el.innerHTML=icon(el.dataset.icon)
function theme(light){
 document.body.classList.toggle('light',light)
 $('theme').innerHTML=icon(light?'moon':'sun')
}
theme(localStorage.getItem('wayo-theme')==='light')
$('theme').onclick=()=>{
 const light=!document.body.classList.contains('light')
 theme(light);localStorage.setItem('wayo-theme',light?'light':'dark')
}
const names={device:'Autorisé',offline:'Hors ligne',unauthorized:'À autoriser',absent:'Débranché'}
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const title=d=>d.name||[d.brand,d.model].filter(Boolean).join(' ')||d.serial
const views=new Map()
let activeDevice=null
let overview=location.hash==='#tous'
let follow=overview||location.hash==='#mosaique'
function fitWall(){
 const grid=$('tiles')
 if(!overview||!views.size){grid.style.gridTemplateColumns='';grid.style.gridTemplateRows='';return}
 const n=views.size,w=grid.clientWidth,h=grid.clientHeight
 let best=-1,cols=1
 for(let c=1;c<=n;c++){
  const rows=Math.ceil(n/c)
  const width=(w-8*(c-1))/c,height=(h-8*(rows-1))/rows
  const size=Math.min(width-2,(height-66)*.46)
  if(size>best){best=size;cols=c}
 }
 grid.style.gridTemplateColumns='repeat('+cols+',minmax(0,1fr))'
 grid.style.gridTemplateRows='repeat('+Math.ceil(n/cols)+',minmax(0,1fr))'
 grid.classList.toggle('dense',w/cols<200||best<120)
}
window.addEventListener('resize',fitWall)
window.addEventListener('hashchange',()=>{
 overview=location.hash==='#tous'
 if(overview||location.hash==='#mosaique')follow=true
 syncViews();render()
})
$('fit').onclick=()=>{location.hash=overview?'mosaique':'tous'}

let data=[],selected,loading=false
const slot=n=>'Hub '+Math.ceil(n/10)+' · Port '+((n-1)%10+1)
const position=d=>d.hub?(d.hub-1)*10+d.port:0
$('slot').add(new Option('Non attribué','0'))
for(let n=1;n<=30;n++)$('slot').add(new Option(slot(n),n))
function render(){
 const online=data.filter(d=>d.state!=='absent')
 const numbers=[['Connectés en USB',online.length],['Autorisés',online.filter(d=>d.state==='device').length],['À vérifier',online.filter(d=>d.state!=='device').length],['Écrans ouverts',data.filter(d=>d.mirror||views.has(d.serial)).length]]
 $('numbers').innerHTML=numbers.map(([label,n],i)=>'<div><i>'+icon(['phone','check','alert','screen'][i])+'</i><span>'+label+'</span><strong>'+n+'</strong></div>').join('')
 $('assigned').textContent=data.filter(d=>position(d)).length+' / 30 attribués'
 const q=$('search').value.toLowerCase().trim()
 const rows=data.filter(d=>(!$('filter').value||d.state===$('filter').value)&&[d.serial,d.brand,d.name,d.model,title(d)].join(' ').toLowerCase().includes(q))
 $('list').innerHTML=rows.map(d=>`<article><div class="phone"><i></i></div><div class="name"><strong>${esc(title(d))}</strong><code>${esc(d.serial)}</code></div><div><span class="pill ${d.state}">${names[d.state]}</span><small>${d.version?'Android '+esc(d.version):d.state==='unauthorized'?'Acceptez le débogage USB sur le téléphone':'—'}</small></div><div>${d.battery==null?'—':esc(d.battery)+' %'+(d.charging?' ⚡':'')}<small>Batterie</small></div><div>${position(d)?slot(position(d)):'Non attribué'}<small>Emplacement</small></div><div class="actions"><button data-edit="${esc(d.serial)}">Modifier</button><button class="primary" data-preview="${esc(d.serial)}" ${d.state==='device'?'':'disabled'}>${views.has(d.serial)?'Voir dans la grille':'Ouvrir l’écran'}</button>${d.mirror?'<button data-close data-screen="'+esc(d.serial)+'">Fermer</button>':''}<button data-screen="${esc(d.serial)}" ${d.state!=='device'&&!d.mirror?'disabled':''}>${d.mirror?'Réafficher ↗':'scrcpy ↗'}</button></div></article>`).join('')||'<article>'+(data.length?'Aucun résultat pour ce filtre.':'Branchez un téléphone Android et activez le débogage USB.')+'</article>'
 $('hubs').innerHTML=[1,2,3].map(h=>{
 const ports=data.filter(d=>d.hub===h)
 return '<section><div class="head"><strong>Hub '+h+'</strong><small>'+ports.length+' / 10 attribués</small></div><div class="ports">'+Array.from({length:10},(_,i)=>{
 const d=ports.find(d=>d.port===i+1)
 return d?`<button data-edit="${esc(d.serial)}" title="${esc(title(d))}" class="${d.state}">${i+1}</button>`:'<button disabled>'+(i+1)+'</button>'
 }).join('')+'</div></section>'}).join('')
}
async function refresh(){
 if(loading)return
 loading=true
 try{
 const r=await fetch('/devices',{headers})
 if(!r.ok)throw Error(r.status===403?'Rechargez la page.':'ADB indisponible.')
 data=await r.json();syncViews();render()
 $('updated').textContent='Mis à jour à '+new Date().toLocaleTimeString('fr-FR')
 $('live').classList.add('online');$('live').textContent='Mac connecté';$('alert').textContent=''
 }catch(e){$('live').classList.remove('online');$('live').textContent='Hors ligne';$('alert').textContent=e.message+' Données non actualisées.'}
 finally{loading=false}
}
async function action(body){
 const r=await fetch('/action',{method:'POST',headers,body:JSON.stringify(body)})
 if(!r.ok)throw Error((await r.json()).error||'Rechargez la page.')
 await refresh()
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-edit],[data-screen]')
 if(!b)return
 const d=data.find(x=>x.serial===(b.dataset.edit||b.dataset.screen))
 if(!d)return
 if(b.dataset.edit){
 selected=d.serial;$('identity').textContent=d.serial;$('label').value=d.name||'';$('slot').value=position(d);$('error').textContent='';$('edit').showModal()
 }else{
 b.disabled=true;b.textContent=b.hasAttribute("data-close")?"Fermeture…":"Ouverture…"
 try{await action({action:b.hasAttribute('data-close')?'close':'open',serial:d.serial})}catch(e){$('alert').textContent=e.message}finally{render()}
 }
})
$('settings').onsubmit=async e=>{
 e.preventDefault()
 const n=Number($('slot').value)
 try{await action({action:'save',serial:selected,name:$('label').value,hub:Math.ceil(n/10),port:n?(n-1)%10+1:0});$('edit').close()}catch(e){$('error').textContent=e.message}
}
$('cancel').onclick=()=>$('edit').close()
$('search').oninput=$('filter').onchange=render
$('refresh').onclick=refresh
refresh();setInterval(refresh,5000)
function syncViews(){
 const ready=data.filter(d=>d.state==='device')
 for(const [id,v] of views){
  const d=ready.find(x=>x.serial===id)
  if(!d)v.remove()
  else v.update(d)
 }
 if(follow)for(const d of ready)if(!views.has(d.serial))addView(d)
 document.body.classList.toggle('overview',overview)
 $('fit').textContent=overview?'Retour au tableau':'Vue globale'
 $('emptyWall').hidden=!!views.size
 $('wall').hidden=!views.size&&!overview
 $('count').textContent=views.size
 fitWall()
 $('mosaique').classList.toggle('solo',views.size===1)
 $('alltext').textContent=follow?'Suivi USB actif':'Ouvrir tous les écrans'
 $('all').setAttribute('aria-pressed',String(follow))
 $('all').title=follow?'Arrêter l’ouverture automatique des nouveaux écrans':'Ouvrir les écrans et suivre les nouvelles connexions'
}
$('all').onclick=()=>{follow=!follow;syncViews();render();if(follow&&views.size)$('wall').scrollIntoView()}
$('scale').onchange=()=>$('tiles').className=$('scale').value
$('closeAll').onclick=()=>{follow=false;for(const v of views.values())v.remove();if(overview){overview=false;history.replaceState(null,'','/')}syncViews();render()}
document.addEventListener('click',e=>{
 const d=data.find(x=>x.serial===e.target.dataset.preview&&x.state==='device')
 if(!d)return
 if(!views.has(d.serial))addView(d)
 syncViews();render();views.get(d.serial).tile.scrollIntoView({block:'nearest'})
})
// Cmd+V dans la page : on route le texte du presse-papiers du Mac vers l'écran actif.
const editable=t=>t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
let pasteLock=0
function routePaste(text){
 if(!text)return
 const now=performance.now()
 if(now-pasteLock<500)return
 const paste=views.get(activeDevice)?.paste
 if(!paste)return
 pasteLock=now
 paste(text)
}
document.addEventListener('paste',e=>{
 if(editable(e.target))return
 e.preventDefault()
 routePaste(e.clipboardData?.getData('text/plain'))
})
document.addEventListener('keydown',e=>{
 if(!(e.metaKey||e.ctrlKey)||e.shiftKey||e.altKey||e.key.toLowerCase()!=='v'||editable(e.target))return
 e.preventDefault()
 navigator.clipboard?.readText().then(routePaste).catch(()=>{})
})
// Clavier du Mac : les touches tapées dans la page sont envoyées à l'écran actif.
const KEYS={Enter:66,Backspace:67,Delete:112,Tab:61,Escape:111,ArrowUp:19,ArrowDown:20,ArrowLeft:21,ArrowRight:22}
document.addEventListener('keydown',e=>{
 if(e.metaKey||e.ctrlKey||e.altKey||editable(e.target))return
 if(views.get(activeDevice)?.type(e))e.preventDefault()
})
function addView(d){
const tile=document.getElementById('tile').content.firstElementChild.cloneNode(true)
document.getElementById('tiles').append(tile)
const $=name=>tile.querySelector('.'+name)
const device=d.serial
let session=0,tapping=false
const viewer={open:true},img=$('display')
let connection,streaming=false,retry
const ctx=img.getContext('2d',{alpha:false})
function paint(source,w,h){
 const sw=source.displayWidth||source.width,sh=source.displayHeight||source.height
 if(img.width!==sw||img.height!==sh){img.width=sw;img.height=sh;resetGestures()}
 ctx.drawImage(source,0,0)
 img.naturalWidth=w;img.naturalHeight=h;img.complete=true
}
async function startVideo(key){
 clearTimeout(retry)
 connection=new AbortController()
 const current=connection
 let frames=0,since=performance.now()
 const timer=setTimeout(()=>current.abort(),5500)
 try{
  await stream(device,headers,current.signal,(frame,w,h)=>{
   if(key!==session)return
   clearTimeout(timer)
   if(!streaming)$('info').textContent='Direct USB · H.264'
   streaming=true;paint(frame,w,h)
   frames++
   const t=performance.now()
   if(t-since>1200){
    $('info').textContent=(fast?'Direct · ':'Direct USB · ')+Math.round(1000*frames/(t-since))+' i/s'
    since=t;frames=0
   }
  },send=>{if(key===session){fast=send;flush()}})
 }catch{}finally{
  clearTimeout(timer);current.abort()
  if(key===session&&viewer.open){
   resetGestures();fast=null;streaming=false;img.complete=false;showFrame(key)
   retry=setTimeout(()=>{if(key===session&&viewer.open)startVideo(++session)},2000)
  }
 }
}
async function showFrame(key){
 if(key!==session||!viewer.open)return
 frameBusy=true;urgent=false
 try{
  if(!document.hidden){
   const r=await fetch('/preview/'+device,{headers})
   if(!r.ok)throw Error()
   const blob=await r.blob()
   if(key!==session)return
   const bitmap=await createImageBitmap(blob)
   if(key===session)paint(bitmap,bitmap.width,bitmap.height)
   bitmap.close()
   if(key!==session)return
   $('info').textContent='Captures USB · '+new Date().toLocaleTimeString('fr-FR')
  }
 }catch{if(key===session){$('info').textContent='Aperçu indisponible · nouvelle tentative…';img.complete=false;$('control').checked=false}}
 if(key===session){frameBusy=false;frameTimer=setTimeout(()=>showFrame(key),urgent?0:350)}
}
function update(row){
 $('model').textContent=title(row)
 $('charge').textContent=row.battery==null?'':(row.charging?'⚡ ':'')+row.battery+' %'
 $('serial').textContent=row.serial+(position(row)?' · '+slot(position(row)):'')
}
function remove(){
 viewer.open=false;session++;resetGestures();clearTimeout(frameTimer);clearTimeout(delay);clearTimeout(retry);clearTimeout(pasteWait);pending=null
 connection?.abort();window.removeEventListener('blur',resetGestures)
 views.delete(device);tile.remove()
}
$('done').innerHTML=icon('close')
$('expand').innerHTML=icon('expand')
$('expand').onclick=async()=>{
 try{if(document.fullscreenElement)await document.exitFullscreen();else await tile.requestFullscreen()}
 catch{tile.classList.toggle('zoom')}
}
function paste(text){
 if(!viewer.open)return
 pending=text
 if(!fast){startVideo(++session);$('info').textContent='Coller dès la reconnexion du canal…';return retryPaste()}
 flush()
}
function flush(){
 if(!pending||!fast)return
 fast({kind:'paste',text:pending})
 $('info').textContent='Texte collé · '+pending.length+' car.'
 pending=null
}
function retryPaste(){
 clearTimeout(pasteWait)
 pasteWait=setTimeout(()=>{
  if(!pending)return
  if(fast)return flush()
  if(!streaming)startVideo(++session)
  $('info').textContent='Canal indisponible · rechargez la page (⌘R)'
  retryPaste()
 },5000)
}
function type(e){
 if(!viewer.open)return false
 if(e.key.length===1){if(fast&&!e.isComposing)fast({kind:'text',text:e.key});return true}
 const code=KEYS[e.key]
 if(code==null)return false
 if(fast){fast({kind:'key',action:0,keycode:code});fast({kind:'key',action:1,keycode:code})}
 return true
}
$('paste').innerHTML=icon('clipboard')
$('paste').onclick=async()=>{
 activeDevice=device
 try{
  const text=await navigator.clipboard.readText()
  if(!text)return $('info').textContent='Presse-papiers vide'
  paste(text)
 }catch{$('info').textContent='Accès au presse-papiers refusé'}
}
$('done').onclick=()=>{follow=false;remove();if(overview&&!views.size){overview=false;history.replaceState(null,'','/')}syncViews();render()}
update(d)
const delay=setTimeout(()=>startVideo(++session),views.size*180)
views.set(device,{tile,remove,update,paste,type})
activeDevice=device
let fast=null,pending,pasteWait,drag=null,delta=0,wheelTimer,frameTimer,frameBusy=false,urgent=false
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n))
function enabled(){
 return viewer.open&&$('control').checked&&img.naturalWidth&&img.complete&&!document.hidden
}
function direct(kind,e,amount){
 const r=img.getBoundingClientRect(),w=img.width,h=img.height
 const x=clamp(Math.floor((e.clientX-r.left)*w/r.width),0,w-1)
 const y=clamp(Math.floor((e.clientY-r.top)*h/r.height),0,h-1)
 fast({kind,x,y,w,h,amount})
}
function feedback(e){
 const stage=$('stage')
 if(!stage?.getBoundingClientRect||typeof document.createElement!=='function')return
 const r=stage.getBoundingClientRect()
 const dot=document.createElement('span')
 dot.className='touch'
 dot.style.left=(e.clientX-r.left)+'px'
 dot.style.top=(e.clientY-r.top)+'px'
 dot.onanimationend=()=>dot.remove()
 stage.append(dot)
}
function resetGestures(){
 if(drag?.live&&fast)direct('cancel',drag.last)

 drag=null;delta=0;clearTimeout(wheelTimer)
}
$('control').onchange=resetGestures
window.addEventListener('blur',resetGestures)
img.draggable=false
function point(e){
 const rect=img.getBoundingClientRect(),width=img.naturalWidth,height=img.naturalHeight
 return {width,height,x:clamp(Math.floor((e.clientX-rect.left)*width/rect.width),0,width-1),
 y:clamp(Math.floor((e.clientY-rect.top)*height/rect.height),0,height-1)}
}
async function gesture(data){
 if(tapping||!enabled())return
 const key=session
 tapping=true
 let code=''
 try{
  const r=await fetch('/action',{method:'POST',headers,body:JSON.stringify({...data,serial:device})})
  if(!r.ok){code=(await r.json().catch(()=>({}))).error||r.status;throw Error()}
 }catch{if(session===key)$('info').textContent='Geste indisponible'+(code?' · '+code:'')}
 finally{
  tapping=false
  if(session===key&&viewer.open){
   if(!streaming){clearTimeout(frameTimer);if(frameBusy)urgent=true;else showFrame(key)}
   if(delta)queueWheel()
  }
 }
}
function queueWheel(){
 clearTimeout(wheelTimer)
 wheelTimer=setTimeout(()=>{
  if(!enabled()||drag){delta=0;return}
  if(tapping)return
  if(Math.abs(delta)<6){delta=0;return}
  const width=img.naturalWidth,height=img.naturalHeight
  const x=Math.round(width*.5)
  const distance=Math.sign(delta)*clamp(Math.abs(delta)/img.clientHeight,.08,.55)
  delta=0
  gesture({action:'swipe',width,height,x,x2:x,y:Math.round(height*(.5+distance/2)),y2:Math.round(height*(.5-distance/2)),duration:155})
 },28)
}
img.addEventListener('wheel',e=>{
 if(!enabled()||e.ctrlKey||e.metaKey)return
 e.preventDefault()
 if(drag||!e.deltaY)return
 const amount=e.deltaY*(e.deltaMode===1?18:e.deltaMode===2?img.clientHeight:1)
 if(fast){
  direct('scroll',e,clamp(-amount/70,-5,5))
  return
 }
 if(delta*amount<0)delta=0
 const first=!delta
 delta=clamp(delta+amount,-img.clientHeight,img.clientHeight)
 if(first&&!tapping)queueWheel()
},{passive:false})
img.onpointerdown=e=>{
 activeDevice=device
 if(!enabled()||tapping||!e.isPrimary||e.button!==0||drag)return
 e.preventDefault();resetGestures()
 document.activeElement?.blur?.()
 feedback(e)
 img.setPointerCapture(e.pointerId)
 drag={id:e.pointerId,start:point(e),x:e.clientX,y:e.clientY,time:performance.now(),moved:false,live:!!fast,last:e}
 if(fast)direct('down',e)
}
function moved(e,d){return Math.hypot(e.clientX-d.x,e.clientY-d.y)>6}
img.onpointermove=e=>{
 if(!drag||drag.id!==e.pointerId)return
 if(!enabled())return resetGestures()
 if(drag.live){drag.last=e;direct('move',e)}
 else if(moved(e,drag))drag.moved=true
}
img.onpointercancel=img.onlostpointercapture=e=>{if(drag?.id===e.pointerId)resetGestures()}
img.onpointerup=e=>{
 const d=drag
 if(!d||d.id!==e.pointerId)return
 drag=null
 if(d.live)return direct(enabled()?"up":"cancel",e)
 if(!enabled())return
 const end=point(e)
 if(end.width!==d.start.width||end.height!==d.start.height)return
 if(!d.moved&&!moved(e,d))return gesture({action:'tap',...d.start})
 if(!moved(e,d))return
 gesture({action:'swipe',...d.start,x2:end.x,y2:end.y,duration:clamp(Math.round(performance.now()-d.time),100,320)})
}
}
if(location.hash==='#oppo'){
 const timer=setInterval(()=>{
  const d=data.find(d=>d.model==='CPH1969'&&d.state==='device')
  if(d){clearInterval(timer);history.replaceState(null,'','/');document.querySelector('[data-preview="'+CSS.escape(d.serial)+'"]')?.click()}
 },300)
 setTimeout(()=>clearInterval(timer),8000)
}
