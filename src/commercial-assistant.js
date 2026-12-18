import {requireValue} from './store.js'
import {commercialRecord,commercialHandoff} from './commercial-records.js'
export const commercialKinds={commercial_contract:'contract',commercial_milestone:'milestone',commercial_receipt_plan:'receipt',commercial_invoice_plan:'invoice'}
export const commercialFields={
 commercial_contract:['id','title','summary','note','customer','contract_no','amount','currency'],
 commercial_milestone:['id','title','summary','note','contract_id','deliverable','acceptance','payment_amount','due_date','delivery_due_date','invoice_required','invoice_due_date'],
 commercial_receipt_plan:['id','title','summary','note','contract_id','milestone_id','amount','currency','due_date'],
 commercial_invoice_plan:['id','title','summary','note','contract_id','milestone_id','amount','currency','due_date'],
}
export const commercialProperties={
 amount:{type:['string','null'],description:'本次合同或收款/开票计划金额，非负十进制文字，最多两位小数；未知null。不能传模型计算汇总或实际状态。'},
 payment_amount:{type:['string','null'],description:'当前节点明确约定的收款金额；未知null，不把合同总价自动复制到每个节点。'},
 currency:{type:'string',pattern:'^[A-Z]{3}$',description:'合同币种三位字母；收款/发票继承固定合同币种，不做汇率换算。'},
 customer:{type:'string',description:'合同客户或签约对方的已知名称；未知留空。'},contract_no:{type:'string'},contract_id:{type:'string',description:'本项目的固定合同版本ID；同批新建合同可用$本批key引用。'},milestone_id:{type:'string',description:'选填，本项目同合同固定节点版本ID；同批新建节点可用$本批key引用。'},
 deliverable:{type:'string',description:'本节点约定交付物，不把计划称为已交付。'},acceptance:{type:'string',description:'约定的验收条件；不是实际验收结论。'},
 due_date:{type:'string',description:'节点收款或收款/发票计划日期YYYY-MM-DD，未知留空。'},delivery_due_date:{type:'string',description:'约定交付期限YYYY-MM-DD，未知留空，与收款日期区分。'},invoice_due_date:{type:'string',description:'明确约定的开票期限YYYY-MM-DD，未知留空。'},invoice_required:{type:['boolean','null'],description:'是否明确约定本节点需开票；未知null，不按模型或税务推断。'},
}
export function prepareCommercialHandoff(store,project_id,id,action){
 const record=commercialRecord(store,project_id,id,{current:true})
 requireValue(typeof action==='string','请选择要由本人核对的具体经营动作')
 return {...commercialHandoff(record,action),project_id,revision:store.project(project_id).revision,notice:'仅准备本人办理入口，未改变经营结果；需本人填写实际日期、凭证依据并确认。'}
}
