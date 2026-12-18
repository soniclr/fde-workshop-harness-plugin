import {fieldReasoning,unresolvedAnswer} from './field-coach.js'

// Use the Host's own composer and answer transport. Never expose inherited
// execution tools, permission prompts or plan-approval intents to this agent.
const short={type:'string',minLength:1,maxLength:80}
const sentence={type:'string',minLength:1,maxLength:400}
const option={type:'object',additionalProperties:false,required:['label'],properties:{label:short,description:sentence}}
const question={type:'object',additionalProperties:false,required:['id','question'],properties:{
  id:short,question:sentence,header:short,options:{type:'array',items:option,minItems:2,maxItems:4},multi_select:{type:'boolean'}
}}
// Only exact standalone responses are reserved. Never classify a sentence
// by keyword, or turn an uncertain response into a negative business fact.
const unknownLabels=new Set(['暂不清楚','暂时不清楚','不清楚','不知道','不确定'])
export const unknownNotice='本人暂不清楚。保留未知，不推断无人负责、未回复或已批准。用一两句说明影响，只给一条现场取证办法就停止，不追问、不催办、不建候选或登记。'

export function projectQuestionTool(ctx,agent,signal,startQuestion){
  const service=ctx.get?.('userQuestions')
  if(typeof service?.ask!=='function')return
  // The permanent scope mask is already in place. Don't allowlist another
  // extension's same-scope registration just because it uses the native name.
  const name=['ask_user_question','workshop_ask_user_question'].find(key=>!ctx.tools.registrations?.get?.(key,agent))
  if(!name)return
  let asking=false
  return {
    name,host:'independent',
    description:'在当前对话输入区只问一件事，等待点选或自填。给 2 至 4 个互斥的单选项，「暂不清楚」单独一项，不能与「没有」合并。需本人描述时可省略选项。不要重复已知信息、代填事实或索取批准。跳过时停止本次办理。不要并行调用。',
    parameters:{type:'object',additionalProperties:false,required:['questions'],properties:{questions:{type:'array',items:question,minItems:1,maxItems:1}}},
    output:{schema:{type:'object'},render:(_args,value)=>[{type:'text',text:JSON.stringify(value)}]},
    async execute(args,exec){
      if(exec?.agent!==agent)throw new Error('请在当前项目原会话中提问')
      if(asking)throw new Error('请先等待本人回答上一题')
      const pending=exec.signal?AbortSignal.any([signal,exec.signal]):signal
      pending.throwIfAborted()
      const [{id,question,header,options,multi_select}]=args.questions
      const labels=options?.map(({label})=>label.trim())||[]
      if(multi_select||new Set(labels).size!==labels.length||labels.filter(label=>unknownLabels.has(label)).length>1||labels.some(label=>{
        const parts=label.split(/\s*(?:[／/、,，]|或者|或)\s*/)
        return parts.length>1&&parts.some(part=>unknownLabels.has(part))
      }))return {answers:[],notice:'问题尚未展示。请改为互斥的单选项，将「暂不清楚」单列，不要和「没有」合并。'}
      const item={id,question,...header?{header}:{},...options?{options:options.map(({label,description})=>({label,...description?{description}:{}})),multiSelect:false}:{}}
      const onAnswer=startQuestion(item)
      asking=true
      try{
        const result=await service.ask({agent,signal:pending,questions:[item]})
        pending.throwIfAborted()
        const answer=result.answers.find(row=>row.id===id)
        const selected=[...(answer?.selected||[])],custom=answer?.custom
        const filled=!!custom?.trim()
        const skipped=!selected.length&&!filled
        const value=filled?custom.trim():selected[0]?.trim()
        const unknown=unresolvedAnswer(value)
        const observation=!skipped&&fieldReasoning(value)
        const {notice,guide=observation}=onAnswer?.({skipped,filled,unknown,observation})||{}
        if(unknown)return {answers:[{id,selected,...filled?{custom}:{}}],notice:unknownNotice+(guide?.check||'')}
        // A one-click answer to a teaching exercise isn't a project fact.
        const coaching=guide?[guide.reason,guide.check||guide.question,filled?'':'点选内容仅用于判断，不作为客户事实。'].join(''):''
        const reply=skipped?'本人已跳过。停止本次办理，不要重问或登记。':guide?.stop?coaching+'本轮停止。最多两句，不复述背景，不说已记下、已登记或已发送。':coaching||notice
        return {answers:[{id,selected,...filled?{custom}:{}}],...reply?{notice:reply}:{}}
      }catch(error){
        pending.throwIfAborted()
        if(error.code==='ASK_CANCELLED'){
          onAnswer?.({skipped:true})
          return {answers:[],notice:'本人已取消。停止本次办理，不要重问或登记。'}
        }
        if(error.code==='NO_PROVIDER'){
          onAnswer?.({unavailable:true})
          return {answers:[],notice:'当前会话不支持点选。请用普通对话发出这一个问题和编号选项，允许自由填写，然后等待回复。不要重试工具。'}
        }
        throw error
      }finally{asking=false}
    },
  }
}

// A category helps tailor the next question. It is not itself a field
// observation, metric sample, adoption event or reusable asset.
const followUps={
  discovery:'请本人讲讲最近一次真实案例中最费劲的一步。不要再问岗位或业务类型。',
  value:'请本人提供一次实际测量、样本来源或统计口径。没有数据就一起设计怎么采样。',
  adoption:'请本人描述最近一次真实用户操作，哪一步需要别人帮忙？',
  reuse:'请本人举出一项具体做法或成果，哪些部分换个项目仍然有用？'
}

export function practiceFollowUp(method){
  return '只选了方向，还缺具体事实。不要建候选或结束引导。现在接着问一题，让本人自填。'+followUps[method.type]
}

export function handoffGuidance(tool){
  const method=tool?'使用 '+tool.name+' 在输入区提问，等待本人的选择或自填内容。工具不可用时改用文字提问。':'用普通对话提出问题，选项加编号，允许直接输入自己的答案，停下来等回复。'
  return '「更多 → 交给助手继续」只指定原事项。查看类直接只读回答。办理类先结合原记录说明现状，问一个最能决定下一步的问题。'+method+'有明确分支时给 2 至 4 个贴合实际的选项，不暗示已完成。需要事实时请本人自由填写，只追问缺项。不要一开始列整张表、开卡、建候选或写入。本人跳过、暂不办理或没有变化就停止，不催登记。正式结果需本人明确要办理后再准备核对卡，请本人在输入区附近点「展开核对」，选择和自填均不能代替本人确认。交办不能审核已有候选。'
}
