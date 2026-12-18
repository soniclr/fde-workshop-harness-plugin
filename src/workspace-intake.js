import {createHash} from 'node:crypto'
import {basename,dirname} from 'node:path'

// Format a suggestion only. This module never probes a directory, resolves a
// relative path, or grants the model access to anything mentioned in chat.
function ownerText(message){
  const {content}=message
  const raw=typeof content==='string'?content:Array.isArray(content)?content
    .filter(block=>block?.type==='text'&&typeof block.text==='string'&&!block.attachment)
    .map(block=>block.text).join('\n'):''
  if(raw.length>20000||raw.includes('\0'))return ''
  const lines=[]
  for(const line of raw.split(/\r?\n/)){
    if(/^\s*(?:```|~~~|(?:附件|材料|引用|示例|原文|会议纪要)(?:内容)?\s*[:：])/.test(line))break
    if(!/^\s*>/.test(line))lines.push(line)
  }
  return lines.join('\n').trim()
}

const pairs={'"':'"',"'":"'","“":"”","‘":"’","「":"」","『":"』","`":"`"}
// A delimiter inside a quoted folder or name is part of that literal.
function clauses(body){
  let end='',start=0
  const parts=[]
  for(let i=0;i<body.length;i++){
    const c=body[i]
    if(end&&c!=='\n'){if(c===end)end='';continue}
    end=pairs[c]||''
    if(/[，,。；;！!\n]/.test(c)){
      parts.push(body.slice(start,i))
      start=i+1
    }else if(c==='放'&&body[i-1]!=='存'||c==='建'||c==='存'){
      const match=/^(?:放到|放在|放至|建在|存放在|存放到)\s*["'“‘「`]?\//.test(body.slice(i))
      if(match&&body.slice(start,i).trim()!=='项目'){parts.push(body.slice(start,i));start=i}
    }
  }
  return [...parts,body.slice(start)].map(part=>part.trim()).filter(Boolean)
}
function literal(text){
  const end=pairs[text[0]]
  if(!end)return text
  return text.endsWith(end)?text.slice(1,-1).trim():''
}
const location=/^(?:项目)?(?:(?:存放位置|父目录|所在目录|目录|文件夹|路径|位置)\s*(?:改为|改成|选用|用|为|是|在|到)?|存放到|存放在|放到|放在|放至|建在|保存到|保存于)\s*[:：]?\s*/
const title=/^(?:项目名(?:称|字)?|名称|名字|取名|命名|改名|名为|名叫|叫做|叫)\s*(?:改为|改成|改叫|叫做|叫|为|是|用)?\s*[:：]?\s*/
const direct=/^(新建|新增|创建|建立|添加|建|接入|导入|登记)\s*(?:(?:一下|一个|个|1个)\s*)?(?:(?:名为|叫做|叫)\s*(.{1,110}?)\s*的)?(已有的?|现有的?|新接手的?|新|客户)?项目/
const retry=/^(?:就按(?:刚才|之前|这个|上面)(?:的)?|继续|重新)?(?:创建|新建|添加|接入|建)(?:一下|好)?(?:这个项目)?(?:吧|就行|即可)?$/
const command=/^\/[^\s/]+(?:\s|$)/
const inquiry=/[？?]|怎么|如何|怎样|能否|能不能|是否|教程|举例|只想|只问/
const cancel=/先别|别建|取消|暂不|不想|(?:不要|不用|无需|不需要|不)(?:再|帮我)?(?:添加|接入|创建|建|新建|新增)/

function draftTurn(message,prior){
  const input=ownerText(message)
  if(!input||command.test(input)||inquiry.test(input)||cancel.test(input))return null
  const body=input.replace(/^(?:请|麻烦|你|帮我|帮忙|给我|替我|直接|我想|我要|我需要|想要|现在|先|再|\s)+/,'')
    .replace(/^(?:把|将)\s*(?:已有的?)?(?:文件夹|目录)?\s*(["'“‘「`]?\/[^\n]+?)\s*接入(?:为|到)?项目$/,'接入项目，目录 $1')
    .replace(/^接入(?:已有的?)?(?:文件夹|目录)/,'接入项目，目录')
  const parts=clauses(body)
  let first=parts[0]||''
  const before=first.match(/^在\s*(["'“‘「`]?\/.*?)(?=新建|添加|创建|建立|建|新增)/)
  if(before)first=first.slice(before[0].length)
  const request=direct.exec(first)
  let {kind,name,path}=prior||{}
  if(request){
    const rest=first.slice(request[0].length)
    // “添加项目成员” and “创建项目计划” are tasks within a project.
    if(rest&&!/^[\s：:"'“‘「`/a-zA-Z0-9]/.test(rest)&&!title.test(rest)&&!location.test(rest))return null
    kind=/接入|导入/.test(request[1])||/已有|现有/.test(request[3])?'connect':'create'
    name='';path=''
    parts[0]=request[2]||rest.replace(/^\s*[:：]\s*/,'').trim()
    if(before)parts.push(before[1].trim().replace(/(?<=[\s"'”’」`])[下里]$/,'').trim())
  }else if(!prior)return null
  else if(retry.test(first))parts.shift()
  else if(!name&&kind==='create'&&!location.test(first)&&!title.test(first)&&
    /^[\p{L}\d][\p{L}\d _·-]{0,60}$/u.test(literal(first))&&!/不清楚|不知道|待定|算了|先不|^(?:看|查|列出|今天|还有|不用|暂停|结束)/.test(first)&&
    (parts.length===1||location.test(parts[1])))parts[0]='名称：'+first
  else if(!title.test(first)&&!location.test(first)&&!/^["'“‘「`]?\//.test(first))return null

  for(const [i,part] of parts.entries()){
    if(!part)continue
    const field=location.exec(part)
    if(field||/^["'“‘「`]?\//.test(part)){
      const value=literal(part.slice(field?.[0].length||0))
      path=/^\/[^/]/.test(value)&&!/[/\\]\.\.?(?:[/\\]|$)|[\x00-\x1f]/.test(value)?value.replace(/\/+$/,''):''
      continue
    }
    const label=title.exec(part)
    if(label||i===0&&request){
      const value=literal(part.slice(label?.[0].length||0))
      name=value.length<=100&&!/[\\/<>:"|?*\x00-\x1f]/.test(value)?value:''
    }
  }
  return {kind,name,path}
}

// A new topic (including “取消”) ends the draft. Only an explicit continuation
// may reuse fields from the same short sequence of owner messages.
export function workspaceIntake(messages){
  if(!Array.isArray(messages))return null
  const turns=[]
  for(let i=messages.length-1;i>=0&&turns.length<6;i--){
    const message=messages[i]
    if(message?.role==='user'&&(!message.source||message.source.kind==='user'))turns.push(message)
  }
  let draft=null
  for(const message of turns.reverse())draft=draftTurn(message,draft)
  if(!draft)return null
  const {id,source}=turns.at(-1)
  const fingerprint=createHash('sha256').update(JSON.stringify([id||source?.rpcId,draft])).digest('hex')
  if(draft.kind==='create'&&draft.name&&basename(draft.path)===draft.name)draft.path=dirname(draft.path)
  return {id:fingerprint,...draft}
}
