import {intakeMaterial} from './quick-intake.cjs'
import {requireValue} from './store.js'
import {readProfessionalRecords} from './professional-records.js'

// Local reading aid for a user's own meeting notes. These are verbatim
// fragments to compare with managed records, never executable instructions,
// identity matches, new file references or a substitute for candidate review.
const iso = date => date.toISOString().slice(0,10)
const weekday = '日一二三四五六'
const asShanghai = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'})
const datePattern=/(?:19|20)\d{2}\s*[-年/.]\s*\d{1,2}\s*[-月/.]\s*\d{1,2}\s*日?(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2}))?/g
const relative=/今天|明天|后天|明日|次日|(?:本|这|下下|下)(?:个)?(?:星期|周|礼拜)[一二三四五六日天]?|(?:星期|周|礼拜)[一二三四五六日天]|下个月/g

function dateOnly(raw){
  const [year,month,day]=raw.match(/\d+/g)?.map(Number)||[]
  if(!year||!day||!month)return
  const stamp=new Date(Date.UTC(year,month-1,day))
  if(stamp.getUTCMonth()!==month-1||stamp.getUTCDate()!==day)return
  if(!raw.includes('T'))return iso(stamp)
  const point=new Date(raw)
  if(Number.isFinite(+point))return asShanghai.format(point)
}

// The event date must be labelled as such, or explicitly attached to a
// meeting heading. Never use upload time, message date or the current day.
function eventDate(text){
  const dates=new Set()
  for(const m of text.matchAll(datePattern)){
    const left=text.slice(Math.max(0,m.index-120),m.index),right=text.slice(m.index+m[0].length,m.index+m[0].length+120)
    if(!/(?:会议|纪要|访谈|沟通|发生|调研|开会)(?:时间|日期|日|于|发生在|发生于)?[：:\s]*(?:上海时间\s*)?$/.test(left)&&
       !(/^\s*(?:[，,· ]*\s*(?:周|星期)[一二三四五六日天])?\s*(?:会议|纪要|访谈|开会|召开|调研)/.test(right)&&/(?:^|\n|[：:])\s*$/.test(left)))continue
    const date=dateOnly(m[0])
    if(!date)return
    const label=right.match(/^[（(，,\s]*(?:周|星期)([一二三四五六日天])/)
    if(label&&weekday[new Date(date).getUTCDay()]!==label[1].replace('天','日'))return
    dates.add(date)
  }
  if(dates.size===1)return [...dates][0]
}

export function meetingDateHint(value,base){
  if(!base)return
  const stamp=new Date(base+'T00:00:00.000Z')
  if(!Number.isFinite(+stamp)||iso(stamp)!==base)return
  let days=({今天:0,明天:1,明日:1,次日:1,后天:2})[value]
  if(days===undefined){
    const match=value.match(/^(本|这|下|下下)?(?:个)?(?:星期|周|礼拜)([一二三四五六日天])$/)
    if(!match)return
    const [,which,label]=match
    const dow=weekday.indexOf(label.replace('天','日'))||7
    days=dow-(stamp.getUTCDay()||7)+(which==='下下'?14:which==='下'?7:0)
    // Unqualified past or same weekdays are ambiguous.
    if(!which&&days<=0)return
  }
  stamp.setUTCDate(stamp.getUTCDate()+days)
  return iso(stamp)
}

function clauseKind(quote){
  // A recording or log may be the *subject* of a permission question, not
  // an observation that the assistant or user inspected the material.
  if(/(?:确认|核实|回复|决定|审批|核对).{0,32}(?:使用范围|使用条件|权限|许可|授权)/u.test(quote))return 'decision'
  if(/(?:暂不|暂缓|排除|范围|限定|先做|只做|仅做|试点|不做)/u.test(quote)&&!/(?:确认|核实|许可|回复|授权)/u.test(quote))return 'scope_intent'
  if(/(?:待定|待核|待决|确认|核实|决定|回复|许可|授权)/u.test(quote)&&!/(?:查看|查到|回放|目击|看到|显示|耗时|分钟)/u.test(quote))return 'decision'
  if(/(?:给|提供|交回|安排|提交|交给|发来|走访|复查|跟进|回访|完成|准备)/u.test(quote))return 'action'
  if(/(?:回放|查看|看到|出现|访谈|查到|找到|显示|分钟|耗时|等待|延误|实际)/u.test(quote))return 'observation'
}

// Keep exclusions beside the scope they qualify. Only split two dated
// follow-ups into separate candidates when each has its own date cue.
function clauses(text){
  const result=[]
  for (const line of text.split(/[\n。；;！？]/)){
    if(!line.trim())continue
    const dated=[...line.matchAll(relative),...line.matchAll(datePattern)].sort((a,b)=>a.index-b.index)
    if(dated.length>=2&&!/(?:改到|改为|改成|改期|延到|延至|推迟|提前|或者|要么|二选一|更正)/.test(line)){
      // Keep a qualification between two dates attached to the original
      // clause. A single comma between each pair is an unambiguous split.
      const cuts=dated.slice(1).map(({index},i)=>{
        const start=dated[i].index+dated[i][0].length
        const marks=[...line.slice(start,index).matchAll(/[,，]/g)]
        return marks.length===1?start+marks[0].index:undefined
      })
      if(cuts.every(Number.isInteger)){
        let start=0
        for(const index of cuts){result.push(line.slice(start,index).trim());start=index+1}
        result.push(line.slice(start).trim())
        continue
      }
    }
    result.push(line.trim())
  }
  return result
}

function readNotes(text,limit){
  if(typeof text!=='string'||!text.trim()||text.length>20000)return
  if(!/(?:纪要|会议|访谈时间|访谈记录|回放|会上|开会|约定|沟通记录)/u.test(text)&&!text.match(relative)&&!text.match(datePattern))return
  const occurred_on=eventDate(text),items=[]
  for(const quote of clauses(text)){
    if(quote.length>300||!quote||items.some(row=>row.quote===quote))continue
    const kind=clauseKind(quote)
    if(!kind)continue
    const item={kind,quote}
    if(kind==='action'||kind==='decision'){
      const days=quote.match(relative)||[]
      const absolute=quote.match(datePattern)||[]
      if(days.length+absolute.length===1&&!/(?:大约|大概|左右|可能|最早|争取|或者|待定|之前|延至|改期)/.test(quote))
        item.proposed_date=days.length?meetingDateHint(days[0],occurred_on):dateOnly(absolute[0])
      if(!item.proposed_date&&(days.length||absolute.length))item.date_unresolved=true
    }
    items.push(item)
  }
  if(!items.length)return
  return {occurred_on,zone:'Asia/Shanghai',items:items.slice(0,limit),truncated:items.length>limit,
    notice:(independentCase(text)?'独立工单另建调查，省略 data.id。新范围用 requirement 首版，只有本人明确指出要修订的对象才沿用旧记录。':'')+
      '每条有日期的跟进用本条 quote 原文作为 source_quote，不合并两人的原句，不省掉原话。原话片段供比对，分类和日期仅供核对。对照整份材料、已存版本与待核稿，保留原话、范围排除项和各自的责任。说法冲突须分别标注来源，转述或推算不能作为第二个独立来源。明确来自同批调查的新需求和行动分别关联本批版本。已核定的行动和许可跟进日期分别填 follow_up_on，期限文字不能代替排期。未解析的时间不能填日期。未获得许可时不使用样本。'}
}

export function meetingReview(text){return readNotes(intakeMaterial(text),8)}

// Only narrow a long quote when the speaker, date, action and words are
// independently identifiable in the original input. Do not infer a date,
// create a change or alter the proposed owner. Conflicts still fail below.
export function matchIntakeQuotes(input,changes){
  const material=intakeMaterial(input)
  if(!material||material===input)return
  const review=readNotes(material,Infinity)
  if(!review)return
  for(const change of changes){
    const {kind,data,source_quote}=change
    const expected=kind==='task'?'action':kind==='decision_pending'?'decision':null
    const owner=data.owner?.trim?.(),date=data.follow_up_on
    if(!expected||!date||!owner||source_quote&&!material.includes(source_quote))continue
    if(source_quote&&review.items.filter(row=>row.proposed_date&&source_quote.includes(row.quote)).length<2)continue
    const title=(data.title||data.name)?.trim?.()
    const matches=review.items.filter(row=>row.kind===expected&&row.quote.startsWith(owner)&&
      /^\s*(?:于|在)?\s*(?:\d{4}|明天|后天|今天|明日|次日|(?:本|下|这)?(?:周|星期|礼拜)[一二三四五六日天])/u.test(row.quote.slice(owner.length))&&
      row.proposed_date&&(!source_quote||source_quote.includes(row.quote))&&
      (title?.length>=2&&row.quote.includes(title)||[data.note,data.scope].some(text=>typeof text==='string'&&text.includes(row.quote))))
    if(matches.length!==1)continue
    const {quote}=matches[0]
    if(material.indexOf(quote)!==material.lastIndexOf(quote))continue
    checkMeetingDate(material,quote,date)
    change.source_quote=quote
  }
}

// Only a positive, explicit description of a separate case changes the
// default. A different number, a similarly named trial or another interview
// alone cannot tell us whether the user meant a revision.
function independentCase(text){
  return text.replace(/[ \t]/g,'').split(/[\n。；;！？,，]/u).some(line=>
    /(?:独立(?:的)?|另(?:外)?一(?:个|张|笔|条)|(?<![更刷重最])新(?:的|增的)?)(?:模拟|测试|脱敏)?工单/u.test(line)&&
    !/(?:不是|并非|没有|不要|不算|无需|如果|是否|尚无|并无).{0,10}工单/u.test(line))
}

// Match an explicit action on the selected object's actual name or ID. A
// title appearing elsewhere in the notes (e.g. “保留…原有内容”) is insufficient.
function requestedRevision(text,target,report){
  const noun=report?'调查':'需求'
  return text.split(/[\n。；;！？,，]/u).some(line=>{
    const clause=line.replace(/\s+/gu,'')
    if(/(?:不要|不用|不应|不再|不得|禁止|暂不|不沿用|不修订|不更新|别|勿|未|无需|是否|如果|建议|考虑|保留原样|保持不变)/u.test(clause))return false
    return [target.id,target.name].some(value=>{
      if(!value)return false
      const name=value.replace(/\s+/gu,'')
      const pos=clause.indexOf(name)
      if(pos<0)return false
      const before=clause.slice(0,pos).replace(/[《「“"]$/u,'')
      const after=clause.slice(pos+name.length).replace(/^[》」”"]/u,'').replace(/^v\d+(?:\.\d+)*/iu,'')
      if(before.endsWith(report?'需求':'调查'))return false
      if(/^(?:修订|更新|升级|升为|新增版本|出新版|增加版本)/u.test(after))return true
      if(after&&!/^(?:的)?(?:新增版本|新版本|作为|来|并|继续|补充|范围|为|做|调整|改为|出|下|上)/u.test(after))return false
      return /(?:沿用|修订|更新|升级|补充|追加到|并入|合入|归入|接着改)(?:原有|已有|原|现有)?$/u.test(before.endsWith(noun)?before.slice(0,-noun.length):before)
    })
  })
}

export function checkMeetingTargets(blocks,changes,scope){
  const revisions=changes.filter(({kind,data})=>kind==='requirement_version'||kind==='professional_report'&&data.id)
  if(!revisions.length||!blocks.length)return
  const latest=blocks.at(-1)==='整理本次对话到项目'?blocks.at(-2):blocks.at(-1)
  // Use the full verified user block even when only a short fragment was
  // quoted. A missing quotation cannot bypass the current user's instruction.
  const source=independentCase(latest||'')?latest:changes.map(({source_quote})=>source_quote&&blocks.findLast(text=>text.includes(source_quote))).find(text=>text&&independentCase(text))
  if(!source)return
  const {store,project_id}=scope
  const instruction=source===latest?source:source+'\n'+latest
  let reports
  for(const {kind,data} of revisions){
    if(kind==='requirement_version'){
      if(typeof data.requirement_id!=='string'||data.requirement_id.startsWith('$'))continue
      const target=store.record(project_id,data.requirement_id,'requirement')
      requireValue(requestedRevision(instruction,target,false),'这份独立工单没有明确指定修订该需求。保留原需求及版本。新范围请用 requirement 新建首版，按本次范围命名，用 source_professional_ids 关联本批调查的 $key。若要沿用旧需求，请本人指明要修订的需求。')
    }else{
      reports??=readProfessionalRecords(store,project_id).filter(row=>row.current&&row.kind==='report')
      const target=reports.find(row=>row.id===data.id)
      if(!target||!(data.practice?.type==='discovery'||target.practice?.type==='discovery'||/调查|调研|访谈|工单/u.test(target.report_type+target.title)))continue
      const name=reports.some(row=>row.id!==target.id&&row.title===target.title)?undefined:target.title
      requireValue(requestedRevision(instruction,{id:target.id,name},true),'这份独立工单没有明确指定修订该调查。保留原调查，使用 professional_report 新建本次调查，省略 data.id，用本批 key 关联新增范围和跟进。')
    }
  }
}

// Only validate a unique quote in the supplied, already-authorized message.
// Never infer which repeated sentence the model meant by similarity.
export function checkMeetingDate(messageText,quote,followUpOn){
  if(!followUpOn||typeof quote!=='string'||!quote.trim())return
  const review=readNotes(messageText,Infinity)
  if(!review)return
  const matches=review.items.filter(item=>item.quote.includes(quote)||quote.includes(item.quote))
  const hasDate=item=>item.proposed_date||item.date_unresolved
  const dated=matches.filter(hasDate)
  // A quote may end part-way through the second follow-up. Containment
  // alone would then silently assign the first person's date to both.
  const quoted=readNotes(quote,Infinity)?.items.filter(hasDate)||[]
  const ambiguous='原话的时间不能唯一确定。保留原句，先向本人核实会议日期和具体复查日，再填写日期。'
  requireValue(quoted.length<=1,'引用了多项跟进，时间不能唯一确定。每项 source_quote 请只引用对应负责人的一段原话，保留人名、日期和动作，不要合并或省略。')
  if(!dated.length)return
  requireValue(dated.length===1&&!dated[0].date_unresolved,ambiguous)
  requireValue(dated[0].proposed_date===followUpOn,'复查日与所引原话的上海日期不一致。请核对日期或本人明确改期的依据。')
}
