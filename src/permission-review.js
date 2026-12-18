// Legacy decisions sometimes lack a subject. This is a reading hint only.
// It never sets a subject or proves approval, scope, access or sample receipt.
export function needsPermissionReview(decision) {
  if (!decision) return false
  if (decision.subject) return decision.subject === 'data_permission'
  if (!['待确认', '附条件确认'].includes(decision.status)) return false
  const title = String(decision.name || decision.title || '').trim().replace(/(?:待确认|待回复)$/, '')
  if (!/(?:资料|数据|样本|文件)(?:(?:使用)?(?:许可|授权)|使用(?:范围|边界))$/.test(title)) return false
  const describesUse = scope => /(?:允许|能否|可否|是否可以)(?:用于|使用|查看|访问)|获准使用|授权范围/.test(scope || '')
  if (describesUse(decision.scope)) return true
  // Recording a conditional reply can replace the original scope. Only
  // consult the original snapshot of this same decision, never a sibling.
  const original = decision.history?.[0]?.snapshot
  return !!decision.id && original?.id === decision.id && original.name === decision.name &&
    !original.subject && describesUse(original.scope)
}
