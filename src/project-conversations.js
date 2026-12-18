import {requireValue} from './store.js'

// The existing binding is still the sole active conversation. History contains
// only inactive IDs and display metadata. Messages and drafts belong to Harness.
export function conversationTitle(runtime,agent){
  if(!agent?.session)return ''
  try{
    const title=runtime?.get?.('sessionTitle')?.get?.(agent.session)?.title
    return typeof title==='string'?title.trim().slice(0,120):''
  }catch{return ''} // Optional host projection, never load a transcript for a label.
}

// ISO timestamps also establish the stable conversation numbers shown by the
// picker. Two fast clicks, or a clock change, must not renumber an older chat.
export function nextConversationTime(scope,current){
  const row=scope.store.db.prepare('SELECT MAX(created_at) AS latest FROM assistant_session_history WHERE mode=? AND project_id=? AND profile=?')
    .get(scope.mode,scope.project_id,current.profile)
  return new Date(Math.max(Date.now(),(Date.parse(current.created_at)||0)+1,(Date.parse(row.latest)||0)+1)).toISOString()
}

export function projectConversations(scope,current,title){
  if(!current)return []
  const rows=scope.store.db.prepare(
    'SELECT session_id,created_at,title FROM assistant_session_history WHERE mode=? AND project_id=? AND profile=?'
  ).all(scope.mode,scope.project_id,current.profile)
  rows.push({session_id:current.session_id,created_at:current.created_at,title})
  rows.sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.session_id.localeCompare(a.session_id))
  return rows.map((row,index)=>({...row,number:rows.length-index}))
}

export function historicalConversation(scope,profile,sessionId){
  return scope.store.db.prepare(
    'SELECT * FROM assistant_session_history WHERE mode=? AND project_id=? AND profile=? AND session_id=?'
  ).get(scope.mode,scope.project_id,profile,sessionId)
}

// Only publish a replacement after the exact target is ready and grouped.
// Compare the old ID inside the transaction so a stale tab can't replace it.
export function activateConversation(scope,current,target,resuming,title){
  const db=scope.store.db,keys=[scope.mode,scope.project_id,current.profile]
  const changed='当前对话已变化，请重新打开项目对话'
  db.exec('BEGIN IMMEDIATE')
  try{
    if(resuming){
      const removed=db.prepare('DELETE FROM assistant_session_history WHERE mode=? AND project_id=? AND profile=? AND session_id=?').run(...keys,target.session_id)
      requireValue(removed.changes===1,changed,409)
    }
    const updated=db.prepare('UPDATE assistant_bindings SET session_id=?,created_at=? WHERE mode=? AND project_id=? AND profile=? AND session_id=?')
      .run(target.session_id,target.created_at,...keys,current.session_id)
    requireValue(updated.changes===1,changed,409)
    db.prepare('INSERT INTO assistant_session_history(mode,project_id,profile,session_id,created_at,title) VALUES(?,?,?,?,?,?)')
      .run(...keys,current.session_id,current.created_at,title)
    db.exec('COMMIT')
  }catch(error){db.exec('ROLLBACK');throw error}
}
