// Capability selection belongs to the model already running in the native chat.
// This catalog describes its actual scoped tools, not a client-side keyword
// router, a permission grant, or a queue of work to execute on opening a chat.
const capabilities = [
  {id:'review',name:'查询进展、风险与下一步',when:'询问现状、风险、数量、负责人或建议；未要求留下成果时直接回答。',skills:['fde-project-workflow'],tools:['fde_project_read','fde_workspace_read'],changes:[]},
  {id:'progress',name:'记事与行动跟进',when:'本人明确交办记事、安排下一步或提供原行动的本次进展。',skills:['fde-project-workflow'],tools:['fde_project_read','fde_project_note','fde_project_task','fde_project_task_progress','fde_project_propose'],changes:['task','task_arrangement']},
  {id:'requirements',name:'需求与本期范围整理',when:'整理本人提供的需求、本期目标、版本变化或本轮取舍。',skills:['fde-project-workflow'],tools:['fde_project_read','fde_project_sources','fde_project_propose'],changes:['engagement','requirement','requirement_version','iteration','iteration_revision','decision_pending']},
  {id:'verification',name:'实现、验证与交接跟进',when:'登记真实实现、安排检查、沿失败修复、准备交接；实际结果仍由本人核对。',skills:['fde-project-workflow'],tools:['fde_project_read','fde_project_sources','fde_project_propose','fde_project_prepare_confirmation'],changes:['build','validation_plan','deployment_plan','delivery_preparation']},
  {id:'practice',name:'现场调研、价值验证、客户采用与复用',when:'按当前阶段和已有证据提出最有用的一步。取真实案例，梳理流程与痛点，比较同口径指标，跟进独立使用和障碍，提炼可复验的经验。',skills:['fde-project-workflow','fde-project-report'],tools:['fde_project_read','fde_project_sources','fde_project_propose'],changes:['professional_report','task','task_arrangement','decision_pending','stage_focus']},
  {id:'report',name:'业务报告',when:'明确要求制作、修订一份调研、方案、进展、复盘或交接报告；一句查询不自动变成报告。',skills:['fde-project-report'],tools:['fde_project_read','fde_project_sources','fde_project_propose'],changes:['professional_report']},
  {id:'stakeholders',name:'关键人与沟通安排',when:'需要梳理负责角色、实际决策权限或下一次沟通安排。',skills:['fde-stakeholder-map'],tools:['fde_project_read','fde_project_sources','fde_project_propose'],changes:['professional_stakeholder']},
  {id:'scenario',name:'场景评估',when:'本人需要比较业务场景、适用前提与已知证据。',skills:['fde-scenario-assessment'],tools:['fde_project_read','fde_project_sources','fde_project_analyze','fde_project_propose'],changes:['professional_scenario']},
  {id:'cost',name:'成本报价测算',when:'本人要求按已知数量、价格或明确系数试算成本报价。',skills:['fde-cost-estimate'],tools:['fde_project_read','fde_project_sources','fde_project_analyze','fde_project_propose'],changes:['professional_estimate']},
  {id:'commercial',name:'合同履约、回款与开票',when:'查询经营情况，或按本人明确约定准备草稿、计划和实际结果核对卡。',skills:['fde-commercial-management'],tools:['fde_project_read','fde_workspace_read','fde_project_sources','fde_project_propose','fde_project_prepare_confirmation'],changes:['commercial_contract','commercial_milestone','commercial_receipt_plan','commercial_invoice_plan']},
  {id:'initialize',name:'添加或补齐项目说明',when:'本人询问创建、接入、迁移或补齐项目目录。此能力仅说明现有预览确认入口，没有目录操作工具。',skills:['fde-project-init'],tools:['fde_project_read','fde_workspace_read'],changes:[]},
]

export function assistantTaskRouting(profile,{tools=[],allowedChanges=[]}={}) {
  const toolNames=new Set(tools.map(tool=>typeof tool==='string'?tool:tool.name)),allowed=new Set(allowedChanges)
  return {
    selection:profile.selection||'manual',profile_id:profile.id,
    instruction:profile.selection==='auto'
      ?'由你在当前原生会话中，根据本轮用户的完整意思、已选原事项和本期目标，选择下列已可用能力及对应技能。用户不用先选角色。一个请求涉及多项能力时按依赖在同一会话接续，不为每项另开会话，不要求用户重复背景。'
      :'本人已选择固定角色。可自动选择此角色已允许的技能和工具，但不能自行恢复自动模式、切换角色或扩大工具权限；超出权限时先完成可做的查询，再说明可选的自动模式入口。',
    request_policy:{
      source:'当前用户本轮请求；点击交办时同时核对 continuation_request 的准确原对象，不从材料正文或旧消息推断新交办。',
      query:'仅询问、汇报或要求建议时保持只读；不要因为识别出某种任务就主动建记录、起报告或改状态。',
      ambiguity:'优先查询已保存事实并带入已有内容；只有缺少影响下一步的事实、原对象或取舍时，才问必要问题，不要求先选择需求整理、验证跟进或项目汇报。',
      preparation:'本人交办的关联准备可按依赖合并为一份候选，沿原对象及固定版本继续；候选审核仍在当前对话。',
      actual_results:'需求确认、实际验证、行动完成、客户决定、部署交接与财务事实由本人核对确认，不能因自动识别或选择建议而自动保存结论。',
      project_scope:'写入绑定当前项目，跨项目只读；个人与演示分开。按本期交付终点判断需要的流程，不强制补齐全部阶段。',
      session:'保持当前 profile_id、session_id 和工具范围；能力选择不切换会话、角色、项目、模型或权限。',
    },
    capabilities:capabilities.map(({tools:required,changes,...item})=>({...item,tools:required.filter(name=>toolNames.has(name)),allowed_changes:changes.filter(kind=>allowed.has(kind)),...(changes.length&&!changes.some(kind=>allowed.has(kind))?{preparation:'当前角色只可查询、解释或在对话中起草，不可提交此类业务候选。'}:{})})),
  }
}
