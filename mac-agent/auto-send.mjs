// Only a fresh explicit dispatch can authorize the final action.
export function authorized(row,now=Date.now()){
  return row?.send===true && typeof row.text==='string' && !!row.text.trim() &&
    Buffer.byteLength(row.text)<=1000 && Number.isFinite(row.issued) &&
    row.issued<=now+5000 && now-row.issued<=60000
}

export function orderIssue(row,current,now=Date.now()){
  if(!current)return 'order-missing'
  if(current.user!==row.user || current.text!==row.text)return 'content-changed'
  if(current.send!==row.send)return 'permission-changed'
  if(row.send){
    if(!authorized(current,now))return now-current.issued>60000?'expired':'invalid-authorization'
    if(!Number.isFinite(row.issued)||current.issued<row.issued)return 'older-authorization'
  }
  if(!row.token || current.token!==row.token)return 'revision-changed'
  return null
}

export async function finish({id,row,result,rows,delivery,screen,tap}){
  const valid=()=>row.send===true && !orderIssue(row,rows.get(id))
  if(result!=='verified'||!valid())return 'draft'
  if(delivery.attempted(id))return 'duplicate'
  const state=screen(row.user)
  if(!state.sendPoint && state.text===row.text && valid())return 'send-unavailable'
  if(!state.focused || state.text!==row.text || !state.sendPoint || !valid())return 'blocked'
  return delivery.reserve(id,row,row.token,async()=>{
    if(!valid())return 'blocked'
    tap(...state.sendPoint)
    return 'unconfirmed'
  })
}
