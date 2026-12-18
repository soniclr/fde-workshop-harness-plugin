// Pure previews. No project state, file access, current dates, or market rates.
export class ProfessionalCalculationError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ProfessionalCalculationError'
    this.status = 400
    this.code = 'INVALID_PROFESSIONAL_CALCULATION'
  }
}

const decimalSchema = (places, maximum) => ({
  anyOf: [
    {type: 'number', minimum: 0, maximum},
    {type: 'string', pattern: `^(?:0|[1-9][0-9]*)(?:\\.[0-9]{1,${places}})?$`, maxLength: 24},
    {type: 'null'},
  ],
})
const textSchema = maxLength => ({type: 'string', maxLength})
const percentageSchema = decimalSchema(4, 100)

export const costCalculationSchema = {
  type: 'object', additionalProperties: false,
  required: ['items'],
  properties: {
    currency: {enum: ['CNY']},
    items: {type: 'array', minItems: 1, maxItems: 100, items: {
      type: 'object', additionalProperties: false, required: ['name', 'unit', 'cadence'],
      properties: {
        name: {...textSchema(160), minLength: 1}, unit: {...textSchema(40), minLength: 1},
        quantity: decimalSchema(4, 1_000_000), unit_price: decimalSchema(2, 1_000_000_000),
        cadence: {enum: ['once', 'monthly']}, source: textSchema(4000),
      },
    }},
    months: {anyOf: [{type: 'integer', minimum: 1, maximum: 120}, {type: 'null'}]},
    contingency_pct: percentageSchema,
    pricing: {type: 'object', additionalProperties: false, required: ['method'], properties: {
      method: {enum: ['cost', 'markup', 'margin']}, rate_pct: percentageSchema,
    }},
    discount_pct: percentageSchema, tax_pct: percentageSchema, assumptions: textSchema(8000),
  },
}

export const scenarioAssessmentSchema = {
  type: 'object', additionalProperties: false, required: ['criteria', 'options'],
  properties: {
    context: textSchema(8000),
    criteria: {type: 'array', minItems: 1, maxItems: 12, items: {
      type: 'object', additionalProperties: false, required: ['key', 'title', 'weight'],
      properties: {key: {...textSchema(64), minLength: 1}, title: {...textSchema(160), minLength: 1}, weight: percentageSchema},
    }},
    options: {type: 'array', minItems: 1, maxItems: 30, items: {
      type: 'object', additionalProperties: false, required: ['name', 'scores', 'gates'],
      properties: {
        name: {...textSchema(160), minLength: 1},
        scores: {type: 'array', maxItems: 12, items: {
          type: 'object', additionalProperties: false, required: ['key'],
          properties: {key: {...textSchema(64), minLength: 1}, score: decimalSchema(4, 5), evidence: textSchema(4000)},
        }},
        gates: {type: 'array', maxItems: 20, items: {
          type: 'object', additionalProperties: false, required: ['name', 'status'],
          properties: {name: {...textSchema(160), minLength: 1}, status: {enum: ['met', 'not_met', 'unknown']}, evidence: textSchema(4000)},
        }},
      },
    }},
  },
}

const MAX_MONEY = 9_000_000_000_000_000n // Cents, checked after every monetary operation.
const PCT_DENOMINATOR = 1_000_000n // Percent to four decimal places: 100% = 1,000,000.
function invalid(message) { throw new ProfessionalCalculationError(message) }
function object(value, keys, path) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) invalid(`${path} 必须是对象`)
  for (const key of Object.keys(value)) if (!keys.includes(key)) invalid(`${path} 包含未知字段 ${key}`)
  return value
}
function text(value, path, max, required = false) {
  if (value === undefined && !required) return ''
  if (typeof value !== 'string' || value.includes('\0') || value.length > max || (required && !value.trim())) invalid(`${path} 必须是${required ? '非空' : ''}文字，最多 ${max} 字符`)
  return value.trim()
}
function list(value, path, min, max) {
  if (!Array.isArray(value) || value.length < min || value.length > max) invalid(`${path} 必须有 ${min} 至 ${max} 项`)
  for (let index = 0; index < value.length; index++) if (!Object.hasOwn(value, index)) invalid(`${path} 不能有空缺项`)
  return value
}
function choice(value, choices, path) {
  if (!choices.includes(value)) invalid(`${path} 仅支持 ${choices.join(' / ')}`)
  return value
}
function decimal(value, places, maximum, path, nullable = true) {
  if (value === undefined || value === null) {
    if (nullable) return null
    invalid(`${path} 必须填写`)
  }
  if (!['number', 'string'].includes(typeof value) || (typeof value === 'number' && !Number.isFinite(value))) invalid(`${path} 必须是有限非负数`)
  const raw = String(value)
  if (raw.length > 24 || !new RegExp(`^(?:0|[1-9][0-9]*)(?:\\.[0-9]{1,${places}})?$`).test(raw)) invalid(`${path} 必须是非负十进制数，最多 ${places} 位小数`)
  const [whole, fraction = ''] = raw.split('.')
  const scaled = BigInt(whole) * (10n ** BigInt(places)) + BigInt(fraction.padEnd(places, '0'))
  if (scaled > BigInt(maximum) * (10n ** BigInt(places))) invalid(`${path} 超过支持的上限 ${maximum}`)
  return scaled
}
function format(value, places = 2) {
  const scale = 10n ** BigInt(places)
  return `${value / scale}.${String(value % scale).padStart(places, '0')}`
}
function compact(value, places) {
  return format(value, places).replace(/0+$/, '').replace(/\.$/, '')
}
function rounded(numerator, denominator) { return (numerator + denominator / 2n) / denominator }
function money(value) {
  if (value < 0n || value > MAX_MONEY) invalid('计算金额超过支持范围，请缩小数量、单价或计费周期')
  return value
}
function missing(field, label) { return {field, label} }
function identity(value) { return value.normalize('NFKC').toLocaleLowerCase('en-US') }

/** Monetary amounts are CNY strings, rounded half up to cents; null means unknown. */
export function calculateCost(input) {
  object(input, ['currency', 'items', 'months', 'contingency_pct', 'pricing', 'discount_pct', 'tax_pct', 'assumptions'], '成本输入')
  const currency = choice(input.currency ?? 'CNY', ['CNY'], 'currency')
  const contingency = decimal(input.contingency_pct ?? 0, 4, 100, 'contingency_pct', false)
  const discount = decimal(input.discount_pct ?? 0, 4, 100, 'discount_pct', false)
  const tax = decimal(input.tax_pct, 4, 100, 'tax_pct')
  const pricingInput = input.pricing ?? {method: 'cost'}
  object(pricingInput, ['method', 'rate_pct'], 'pricing')
  const method = choice(pricingInput.method, ['cost', 'markup', 'margin'], 'pricing.method')
  const rate = decimal(method === 'cost' ? pricingInput.rate_pct ?? 0 : pricingInput.rate_pct, 4, 100, 'pricing.rate_pct')
  if (method === 'margin' && rate === PCT_DENOMINATOR) invalid('目标毛利率须小于 100%，毛利率按收入为分母计算')
  if (method === 'cost' && (rate !== 0n || discount !== 0n || tax !== null)) invalid('仅成本测算不应用定价、折扣或税率；需要报价时请选择 markup 或 margin')
  const months = input.months ?? null
  if (months !== null && (!Number.isInteger(months) || months < 1 || months > 120)) invalid('months 必须为 1 至 120 的整数')
  const missingInputs = []
  const notices = []
  let knownBaseCost = 0n
  const rows = list(input.items, 'items', 1, 100).map((item, index) => {
    const prefix = `items.${index}`
    object(item, ['name', 'quantity', 'unit', 'unit_price', 'cadence', 'source'], prefix)
    const name = text(item.name, `${prefix}.name`, 160, true)
    const unit = text(item.unit, `${prefix}.unit`, 40, true)
    const quantity = decimal(item.quantity, 4, 1_000_000, `${prefix}.quantity`)
    const unitPrice = decimal(item.unit_price, 2, 1_000_000_000, `${prefix}.unit_price`)
    const cadence = choice(item.cadence, ['once', 'monthly'], `${prefix}.cadence`)
    const source = text(item.source, `${prefix}.source`, 4000)
    if (quantity === null) missingInputs.push(missing(`${prefix}.quantity`, `${name}：补充数量`))
    if (unitPrice === null) missingInputs.push(missing(`${prefix}.unit_price`, `${name}：补充每${unit}单价`))
    if (!source) notices.push(`${name}：尚未说明数量和单价的来源，供本人核对。`)
    const periodCost = quantity === null || unitPrice === null ? null : money(rounded(quantity * unitPrice, 10_000n))
    const totalCost = periodCost === null || (cadence === 'monthly' && months === null) ? null : money(periodCost * BigInt(cadence === 'monthly' ? months : 1))
    if (totalCost !== null) knownBaseCost = money(knownBaseCost + totalCost)
    return {name, unit, quantity: quantity === null ? null : compact(quantity, 4), unit_price: unitPrice === null ? null : format(unitPrice), cadence, source, period_cost: periodCost === null ? null : format(periodCost), total_cost: totalCost === null ? null : format(totalCost), complete: totalCost !== null}
  })
  if (rows.some(item => item.cadence === 'monthly') && months === null) missingInputs.push(missing('months', '补充经常性费用的估算月数'))
  if (method !== 'cost' && rate === null) missingInputs.push(missing('pricing.rate_pct', method === 'markup' ? '补充成本加成率' : '补充目标毛利率'))
  const costComplete = rows.every(item => item.complete)
  const quoteComplete = costComplete && method !== 'cost' && rate !== null
  const base = costComplete ? knownBaseCost : null
  const contingencyAmount = base === null ? null : money(rounded(base * contingency, PCT_DENOMINATOR))
  const withContingency = base === null ? null : money(base + contingencyAmount)
  const beforeDiscount = !quoteComplete ? null : money(method === 'markup'
    ? rounded(withContingency * (PCT_DENOMINATOR + rate), PCT_DENOMINATOR)
    : rounded(withContingency * PCT_DENOMINATOR, PCT_DENOMINATOR - rate))
  const discountAmount = beforeDiscount === null ? null : money(rounded(beforeDiscount * discount, PCT_DENOMINATOR))
  const netPrice = beforeDiscount === null ? null : money(beforeDiscount - discountAmount)
  const taxAmount = netPrice === null || tax === null ? null : money(rounded(netPrice * tax, PCT_DENOMINATOR))
  const grossPrice = taxAmount === null ? null : money(netPrice + taxAmount)
  const normalized = {
    currency, items: rows.map(({name, quantity, unit, unit_price, cadence, source}) => ({name, quantity, unit, unit_price, cadence, source})), months,
    contingency_pct: compact(contingency, 4), pricing: {method, rate_pct: rate === null ? null : compact(rate, 4)},
    discount_pct: compact(discount, 4), tax_pct: tax === null ? null : compact(tax, 4), assumptions: text(input.assumptions, 'assumptions', 8000),
  }
  notices.push('本次金额按人民币 CNY 计算，未作汇率换算。')
  if (method === 'cost') notices.push('仅成本测算，尚未形成报价。')
  if (method === 'margin' && discount > 0n) notices.push('目标毛利率用于折前定价；折扣会降低折后毛利率，请核对折后价格。')
  if (tax === null) notices.push('税率未指定，未计税；这不表示免税或税率为零。')
  if (!costComplete) notices.push('已知小计仅包含数量、单价和计费周期齐全的行；缺项没有按零计算，不能作为完整承诺报价。')
  notices.push('结果为待本人核对的测算草案，未发送客户、未确认合同或批准预算。')
  const amounts = {known_base_cost: knownBaseCost, base_cost: base, contingency: contingencyAmount, cost_with_contingency: withContingency, price_before_discount: beforeDiscount, discount: discountAmount, net_price: netPrice, tax: taxAmount, gross_price: grossPrice}
  return {
    kind: 'cost', normalized, complete: costComplete && (method === 'cost' || quoteComplete), cost_complete: costComplete, quote_complete: quoteComplete,
    tax_status: tax === null ? 'not_specified' : 'specified', items: rows,
    totals: Object.fromEntries(Object.entries(amounts).map(([key, value]) => [key, value === null ? null : format(value)])),
    missing_inputs: missingInputs,
    formula: '行成本=数量×单位价格；月费行再×月数；成本合计后加预备费。成本加成定价=含预备费成本×(1+加成率)；目标毛利定价=含预备费成本÷(1−毛利率)；折后未税价=定价−折扣；含税价=折后未税价+税额。',
    rounding: '数量最多4位小数，单价精确到分，百分比最多4位小数。每行每计费周期先四舍五入到分，再累计周期；预备费、定价、折扣和税额逐步四舍五入到分。',
    notices,
  }
}

/** Scores are evidence-backed suggestions, never project decisions or gate approvals. */
export function assessScenarios(input) {
  object(input, ['criteria', 'options', 'context'], '场景输入')
  const criterionKeys = new Set()
  let totalWeight = 0n
  const criteria = list(input.criteria, 'criteria', 1, 12).map((item, index) => {
    const prefix = `criteria.${index}`
    object(item, ['key', 'title', 'weight'], prefix)
    const key = text(item.key, `${prefix}.key`, 64, true)
    if (criterionKeys.has(identity(key))) invalid(`criteria.key 重复：${key}`)
    criterionKeys.add(identity(key))
    const title = text(item.title, `${prefix}.title`, 160, true)
    const weight = decimal(item.weight, 4, 100, `${prefix}.weight`, false)
    if (weight === 0n) invalid(`${prefix}.weight 须大于零；不参与比较的标准请移除`)
    totalWeight += weight
    return {key, title, weight: compact(weight, 4), scaledWeight: weight}
  })
  if (totalWeight !== PCT_DENOMINATOR) invalid('共同评估标准的权重合计必须为 100%')
  const names = new Set()
  const missingInputs = []
  const normalizedOptions = []
  const options = list(input.options, 'options', 1, 30).map((item, optionIndex) => {
    const prefix = `options.${optionIndex}`
    object(item, ['name', 'scores', 'gates'], prefix)
    const name = text(item.name, `${prefix}.name`, 160, true)
    if (names.has(identity(name))) invalid(`options.name 重复：${name}`)
    names.add(identity(name))
    const scoreMap = new Map()
    for (const [index, entry] of list(item.scores, `${prefix}.scores`, 0, 12).entries()) {
      object(entry, ['key', 'score', 'evidence'], `${prefix}.scores.${index}`)
      const key = text(entry.key, `${prefix}.scores.${index}.key`, 64, true)
      if (!criteria.some(criterion => criterion.key === key)) invalid(`${prefix}.scores 包含未知评估标准 ${key}`)
      if (scoreMap.has(key)) invalid(`${prefix}.scores 重复评估标准 ${key}`)
      scoreMap.set(key, {score: decimal(entry.score, 4, 5, `${prefix}.scores.${index}.score`), evidence: text(entry.evidence, `${prefix}.scores.${index}.evidence`, 4000)})
    }
    const optionMissing = []
    let weightedNumerator = 0n, knownWeight = 0n
    const scores = criteria.map(criterion => {
      const entry = scoreMap.get(criterion.key) ?? {score: null, evidence: ''}
      const effective = entry.score !== null && entry.evidence !== ''
      if (entry.score === null) optionMissing.push(missing(`${prefix}.scores.${criterion.key}.score`, `${name} / ${criterion.title}：尚未评分`))
      else if (!entry.evidence) optionMissing.push(missing(`${prefix}.scores.${criterion.key}.evidence`, `${name} / ${criterion.title}：补充评分依据`))
      if (effective) { weightedNumerator += criterion.scaledWeight * entry.score; knownWeight += criterion.scaledWeight }
      return {key: criterion.key, score: entry.score === null ? null : compact(entry.score, 4), evidence: entry.evidence, effective_score: effective ? compact(entry.score, 4) : null}
    })
    const gateNames = new Set()
    const gates = list(item.gates, `${prefix}.gates`, 0, 20).map((gate, index) => {
      object(gate, ['name', 'status', 'evidence'], `${prefix}.gates.${index}`)
      const gateName = text(gate.name, `${prefix}.gates.${index}.name`, 160, true)
      if (gateNames.has(identity(gateName))) invalid(`${prefix}.gates 重复门槛 ${gateName}`)
      gateNames.add(identity(gateName))
      const status = choice(gate.status, ['met', 'not_met', 'unknown'], `${prefix}.gates.${index}.status`)
      const evidence = text(gate.evidence, `${prefix}.gates.${index}.evidence`, 4000)
      const effectiveStatus = evidence ? status : 'unknown'
      if (status === 'unknown') optionMissing.push(missing(`${prefix}.gates.${index}.status`, `${name} / ${gateName}：条件待核实`))
      else if (!evidence) optionMissing.push(missing(`${prefix}.gates.${index}.evidence`, `${name} / ${gateName}：补充条件依据`))
      return {name: gateName, status, evidence, effective_status: effectiveStatus}
    })
    if (!gates.length) optionMissing.push(missing(`${prefix}.gates`, `${name}：尚未定义必须满足的业务条件`))
    const gateStatus = !gates.length ? 'not_defined' : gates.some(gate => gate.effective_status === 'not_met') ? 'blocked' : gates.some(gate => gate.effective_status === 'unknown') ? 'unknown' : 'ready'
    const scoreComplete = knownWeight === PCT_DENOMINATOR
    // weight is percent×10,000 and score is score×10,000; convert 0..5 to 0..100.
    const scoreCents = rounded(weightedNumerator, 5_000_000n)
    const upperCents = rounded(weightedNumerator + (PCT_DENOMINATOR - knownWeight) * 50_000n, 5_000_000n)
    normalizedOptions.push({name, scores: scores.map(({key, score, evidence}) => ({key, score, evidence})), gates: gates.map(({name, status, evidence}) => ({name, status, evidence}))})
    missingInputs.push(...optionMissing)
    return {name, score_complete: scoreComplete, weighted_score: scoreComplete ? format(scoreCents) : null, known_weighted_score: format(scoreCents), score_range: {min: format(scoreCents), max: format(upperCents)}, known_weight_pct: format(rounded(knownWeight, 100n)), gate_status: gateStatus, eligible: scoreComplete && gateStatus === 'ready', scores, gates, missing_inputs: optionMissing}
  })
  const ranked = options.filter(option => option.eligible).map(option => ({name: option.name, weighted_score: option.weighted_score}))
    .sort((a, b) => Number(b.weighted_score) - Number(a.weighted_score))
  let previousScore, previousRank
  const rankedOptions = ranked.map((entry, index) => {
    const rank = entry.weighted_score === previousScore ? previousRank : index + 1
    previousScore = entry.weighted_score; previousRank = rank
    return {...entry, rank}
  })
  return {
    kind: 'scenario', normalized: {criteria: criteria.map(({key, title, weight}) => ({key, title, weight})), options: normalizedOptions, context: text(input.context, 'context', 8000)},
    complete: missingInputs.length === 0, options, ranked_options: rankedOptions,
    leading_options: rankedOptions.filter(entry => entry.rank === 1).map(entry => entry.name), missing_inputs: missingInputs,
    formula: '各标准分值为0至5；总分=Σ(权重百分数×分值÷5)，满分100。未知或缺依据的评分保留缺项，不按零认定；区间上限按未知项最高5分计算，未对已知部分重新归一。',
    notices: ['权重与评分标准由本人核对；依据文字仍需核实，计算器不验证原件真实性。', '必须满足的条件需覆盖适用的许可、数据和采纳等前提；未满足、未知或没有依据的条件不能靠高分抵消。', '排序仅包含评分完整且已登记条件均满足的候选；结果为待本人核对的优先级草案，不是客户批准、授权、实际测试或自动决策。'],
  }
}
