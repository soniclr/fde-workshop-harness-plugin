// A validation's status is the saved business conclusion; result can also be
// a human explanation in older or canonical records. Never promote that prose.
const statuses=new Set(['未运行','待验证','样例','未通过','部分通过','通过','受阻'])
const actualResults=new Set(['未通过','部分通过','通过','受阻'])
const clean=value=>typeof value==='string'?value.trim():''
export function validationResult(record={}){
 const status=clean(record.status),result=clean(record.result)
 if(statuses.has(status))return status
 if(status)return '待核对'
 return statuses.has(result)?result:'待核对'
}
export function isActualValidation(record={}){
 return record.actual_run===true&&!['plan','sample'].includes(record.purpose)&&actualResults.has(validationResult(record))
}

// A result describes one sample. Legacy batches retain their aggregate result,
// but a batch cannot take the place of an explicitly identified failing input.
export function compareRetest(source,record){
 if(!source||!isActualValidation(source)||!isActualValidation(record))return {comparable:false,reason:'缺少两次独立实测，不能直接比较'}
 const changed=[]
 const dims=[['environment','环境'],['dataVersion','资料版本','data_version'],['configVersion','配置','config_version']]
 if(source.sample_id||record.sample_id)dims.push(['sample_id','样本编号'],['sample_input','输入'],['expected_output','预期'])
 for(const [key,label,alias] of dims){
  const from=clean(source[key]||source[alias]),to=clean(record[key]||record[alias])
  if(from!==to||(!from&&(source.sample_id||record.sample_id)))changed.push(label)
 }
 const prior=source.requirement_version_ids||source.requirementVersions||[]
 const next=record.requirement_version_ids||record.requirementVersions||[]
 if(!next.length||next.some(id=>!prior.includes(id)))changed.push('固定需求')
 if(source.project_id&&record.project_id&&source.project_id!==record.project_id)changed.push('所属项目')
 return changed.length?{comparable:false,reason:changed.join('、')+'不同或缺失，不可直接比较'}:
  {comparable:true,reason:source.sample_id?'同一输入、预期和验证条件':'同批资料与验证条件，未登记单个样本'}
}

export function validationSample(payload,record,required){
 const fields=['sample_id','sample_input','expected_output','actual_output']
 const values=fields.map(key=>Object.hasOwn(payload,key)?payload[key]:record[key])
 if(record.sample_id){
  for(const key of fields.slice(0,3))if(Object.hasOwn(payload,key))
   required(clean(payload[key])===record[key],'本次填写保留原计划的样本编号、输入与预期。如更换样本，请另行安排检查。')
 }
 if(!values.some(Boolean))return {}
 const labels=['样本编号','样本输入','预期输出','本次实际输出']
 const sample={}
 for(const [index,value] of values.entries()){
  const key=fields[index]
  if(value==null||value==='')continue
  required(typeof value==='string'&&value.length<=4000&&!value.includes('\0'),labels[index]+'格式无效')
  if(clean(value))sample[key]=clean(value)
 }
 if(!Object.keys(sample).length)return {}
 for(const [index,key] of fields.entries()){
  if(key==='actual_output'&&!isActualValidation(record)){
   required(!sample[key],'未实际运行不能填写实测输出')
   continue
  }
  required(!!sample[key],'逐条核对样本时请填写'+labels[index])
 }
 return sample
}
