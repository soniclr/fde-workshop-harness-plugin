import { DatabaseSync } from 'node:sqlite'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync, lstatSync, existsSync } from 'node:fs'
import { isAbsolute, resolve, dirname, basename, join } from 'node:path'
import { noLinks, requireValue, validateDatabase, WorkshopError } from './store.js'

const STATE_KIND = 'fde-local-workbench-v1'
const LIMIT = 64 * 1024 * 1024
const CONTEXT = ['goal', 'stage', 'health', 'next_milestone', 'adoption', 'reuse', 'evidence']
const SPECS = {
  requirements: ['name'], requirement_versions: ['name', 'path', 'status', 'summary'],
  iterations: ['name', 'scopeVersion', 'scope', 'remaining', 'status', 'path'],
  builds: ['name', 'path', 'status', 'summary', 'iterationScopeVersion'],
  tasks: ['title', 'owner', 'status', 'due', 'note', 'evidence'],
  validations: ['name', 'environment', 'dataVersion', 'configVersion', 'result', 'status', 'evidence', 'note', 'path'],
  decisions: ['name', 'status', 'scope', 'decider', 'evidence', 'path'],
  deployments: ['name', 'status', 'environment', 'evidence', 'path'], deliveries: ['name', 'status', 'evidence', 'path'],
}
const REFS = { iterations: 'requirementVersions', builds: 'requirementVersions', tasks: 'requirement_version_ids', validations: 'requirementVersions', deliveries: 'requirementVersions' }
const COLLECTIONS = ['requirements', 'iterations', 'tasks', 'validations', 'decisions', 'deployments', 'deliveries', 'activity']
const TABLES = ['projects', 'project_context', ...Object.keys(SPECS), ...Object.keys(REFS).map(k => k + '_requirements'), 'validation_build_requirements', 'activity', 'settings', 'imports', 'operations', 'audit']
const clone = value => JSON.parse(JSON.stringify(value))
const stable = value => JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.keys(item).sort().map(k => [k, item[k]])) : item)
const hash = value => createHash('sha256').update(value).digest('hex')
const object = (value, label) => { requireValue(value && typeof value === 'object' && !Array.isArray(value), label + '必须是对象', 409); return value }
const ident = (value, label) => { requireValue(typeof value === 'string' && value.length > 0 && value.length <= 500 && !value.includes('\0'), label + '标识无效', 409); return value }
const array = (value, label) => { requireValue(Array.isArray(value) && value.length <= 100000, label + '必须是有效列表', 409); return value }
function json(value, label) { try { return JSON.parse(value) } catch { throw new WorkshopError(label + '不是有效JSON', 409) } }
function ordinaryFile(path) {
  requireValue(typeof path === 'string' && isAbsolute(path), '请指定来源的绝对路径')
  const source = noLinks(path)
  requireValue(existsSync(source) && lstatSync(source).isFile(), '导入来源不存在或不是普通文件', 404)
  requireValue(lstatSync(source).size <= LIMIT, '导入来源超过64MiB，请先拆分核对', 413)
  return source
}
function unpack(row, fields) {
  const present = array(json(row.present, '字段列表'), '字段列表')
  const value = clone(object(json(row.extra, '扩展字段'), '扩展字段'))
  for (const field of fields) if (present.includes(field)) value[field] = row[field]
  return value
}

/** Reconstruct Repository._load without importing Python or writing the source. */
function sqliteSource(path) {
  const source = ordinaryFile(path), db = new DatabaseSync(source, { readOnly: true })
  try {
    db.exec('PRAGMA query_only=ON; BEGIN')
    requireValue(db.prepare('PRAGMA integrity_check').get().integrity_check === 'ok', '来源数据库完整性检查失败', 409)
    const schema = db.prepare("SELECT name,type,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all()
    const revisions = db.prepare('SELECT version_num FROM alembic_version').all()
    requireValue(revisions.length === 1 && revisions[0].version_num === '0003', '只支持原Web工作台0003结构；未知或旧结构请先在原工程明确升级', 409)
    for (const name of TABLES) requireValue(schema.some(s => s.name === name && s.type === 'table'), '来源数据库缺少已知数据表：' + name, 409)
    requireValue(schema.every(s => s.type === 'index' || s.type === 'table' && [...TABLES, 'alembic_version'].includes(s.name)), '来源包含未知表、视图或触发器，拒绝不完整导入', 409)
    requireValue(db.prepare('PRAGMA foreign_key_check').all().length === 0, '来源数据库存在失效关联', 409)
    const tables = Object.fromEntries(TABLES.map(name => {
      const rows = db.prepare(`SELECT * FROM "${name}" ORDER BY rowid LIMIT 100001`).all()
      requireValue(rows.length <= 100000, '来源表记录过多：' + name, 413)
      return [name, rows]
    }))
    requireValue(tables.operations.every(row => row.status === 'complete'), '原工作台仍有待重试文件操作，请先在原工作台执行 retry-exports 并核对完成，再重新预览导入；本插件不会代替原工程执行待办', 409)
    const projectsById = new Map(tables.projects.map(row => [row.id, row]))
    const has = (table, project, id) => tables[table].some(row => row.project_id === project && row.id === id)
    for (const name of TABLES.filter(name => !['projects', 'settings', 'imports'].includes(name))) {
      for (const row of tables[name]) requireValue(projectsById.has(row.project_id), '来源记录缺少所属项目：' + name, 409)
    }
    for (const row of tables.requirement_versions) requireValue(has('requirements', row.project_id, row.requirement_id), '来源需求版本的父需求失效', 409)
    for (const row of tables.builds) requireValue(has('iterations', row.project_id, row.iteration_id), '来源构建的父迭代失效', 409)
    for (const [name] of Object.entries(REFS)) for (const ref of tables[name + '_requirements']) {
      requireValue(has(name, ref.project_id, ref.owner_id) && has('requirement_versions', ref.project_id, ref.version_id), '来源需求关联失效或跨项目：' + name, 409)
    }
    for (const row of tables.tasks) if (row.iteration_id) requireValue(has('iterations', row.project_id, row.iteration_id), '来源行动的迭代关联失效', 409)
    for (const name of ['validations', 'deployments', 'deliveries']) for (const row of tables[name]) {
      for (const key of ['build_id', 'candidate_build_id', 'actual_build_id']) if (row[key]) requireValue(has('builds', row.project_id, row[key]), '来源构建关联失效或跨项目：' + name, 409)
    }
    for (const ref of tables.validation_build_requirements) {
      const validation = tables.validations.find(row => row.project_id === ref.project_id && row.id === ref.validation_id)
      requireValue(validation && validation.build_id === ref.build_id && tables.builds_requirements.some(row => row.project_id === ref.project_id && row.owner_id === ref.build_id && row.version_id === ref.version_id), '来源验证和固定构建的关联失效', 409)
    }
    const projects = tables.projects.sort((a, b) => a.position - b.position).map(projectRow => {
      const pid = projectRow.id
      const rows = name => tables[name].filter(row => row.project_id === pid).sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      const project = { ...object(json(projectRow.registry_extra, '项目扩展'), '项目扩展'), id: pid, name: projectRow.name, root: projectRow.root, demo: !!projectRow.demo, archived: !!projectRow.archived, archived_at: projectRow.archived_at }
      const state = clone(object(json(projectRow.state_extra, '状态扩展'), '状态扩展'))
      const present = array(json(projectRow.state_present, '状态字段'), '状态字段')
      for (const key of ['kind', 'project_name', 'revision']) if (present.includes(key)) state[key] = projectRow[key]
      const context = rows('project_context')[0]
      if (context && present.includes('context')) state.context = unpack(context, CONTEXT)
      const entities = Object.fromEntries(Object.entries(SPECS).map(([name, fields]) => [name, rows(name).map(row => ({ row, value: unpack(row, ['id', ...fields]) }))]))
      for (const [name, refKey] of Object.entries(REFS)) for (const entity of entities[name]) {
        if (json(entity.row.present, '字段列表').includes(refKey)) entity.value[refKey] = rows(name + '_requirements').filter(ref => ref.owner_id === entity.row.id).map(ref => ref.version_id)
      }
      for (const req of entities.requirements) req.value.versions = entities.requirement_versions.filter(v => v.row.requirement_id === req.row.id).map(v => v.value)
      for (const iteration of entities.iterations) iteration.value.builds = entities.builds.filter(b => b.row.iteration_id === iteration.row.id).map(b => b.value)
      for (const name of ['tasks', 'validations', 'deployments', 'deliveries']) for (const entity of entities[name]) {
        const keys = json(entity.row.present, '字段列表')
        if (name === 'tasks' && keys.includes('iteration_id')) entity.value.iteration_id = entity.row.iteration_id
        for (const [key, column] of [['build', 'build_id'], ['candidateBuild', 'candidate_build_id'], ['actualBuild', 'actual_build_id']]) {
          if (column in entity.row && keys.includes(key)) entity.value[key] = entity.row[column]
        }
      }
      for (const name of COLLECTIONS) state[name] = name === 'activity' ? rows(name).map(row => unpack(row, ['sequence', 'revision', 'type', 'summary', 'detail'])) : entities[name].map(item => item.value)
      return { project, state }
    })
    return { format: 'web-sqlite', schema: '0003', projects, raw_tables: tables, schema_sql: schema }
  } finally { db.close() }
}

function legacySource(path) {
  requireValue(typeof path === 'string' && isAbsolute(path), '请指定旧管理记录或项目的绝对路径')
  let selected = noLinks(path)
  requireValue(existsSync(selected), '旧管理记录来源不存在', 404)
  if (lstatSync(selected).isDirectory()) selected = basename(selected) === '工作台管理' ? join(selected, '管理记录.json') : join(selected, '工作台管理', '管理记录.json')
  const files = []
  const read = file => {
    const actual = ordinaryFile(file), bytes = readFileSync(actual)
    files.push({ path: actual, sha256: hash(bytes) })
    let text
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { throw new WorkshopError('旧管理记录必须是UTF-8', 409) }
    return object(json(text, '旧管理记录'), '旧管理记录')
  }
  const input = read(selected), warnings = []
  let projects
  if (Array.isArray(input.projects)) {
    requireValue(input.kind === STATE_KIND, '旧项目注册表格式未知', 409)
    projects = input.projects.map(project => {
      object(project, '项目注册信息'); requireValue(isAbsolute(project.root ?? ''), '注册项目必须有明确绝对路径', 409)
      return { project, state: read(join(noLinks(project.root), '工作台管理', '管理记录.json')) }
    })
  } else {
    const root = basename(dirname(selected)) === '工作台管理' ? dirname(dirname(selected)) : dirname(selected)
    const state = input.state ? object(input.state, '旧项目状态') : input
    const project = input.project ? object(input.project, '项目注册信息') : { id: state.project_id || 'legacy-' + hash(root).slice(0, 24), name: state.project_name || basename(root), root }
    if (!input.project && !state.project_id) warnings.push('来源没有项目注册标识；已按明确指定的项目目录生成稳定标识，原需求与其他对象标识保持原样。')
    projects = [{ project, state }]
  }
  return { format: 'legacy-json', projects, files, registry: Array.isArray(input.projects) ? input : null, warnings }
}

function prepared(source) {
  const warnings = [...(source.warnings || [])], projects = []
  const projectIds = new Set(), roots = new Set()
  for (const item of array(source.projects, '项目')) {
    const project = clone(object(item.project, '项目')), state = clone(object(item.state, '项目状态'))
    ident(project.id, '项目'); ident(project.name, '项目名称')
    requireValue(isAbsolute(project.root ?? ''), '项目必须保留明确的绝对目录', 409); noLinks(project.root)
    requireValue(!projectIds.has(project.id) && !roots.has(resolve(project.root)), '来源项目标识或目录重复', 409)
    projectIds.add(project.id); roots.add(resolve(project.root))
    requireValue(state.kind === STATE_KIND && Number.isSafeInteger(state.revision) && state.revision >= 0, '项目管理记录类型或revision无效', 409)
    for (const name of COLLECTIONS) array(state[name], name)
    object(state.context ?? {}, '项目上下文')
    const records = [], refs = [], ids = new Map()
    const add = (kind, value) => {
      object(value, kind); ident(value.id, kind)
      requireValue(!ids.has(value.id), '同项目对象标识重复，无法无损导入：' + value.id, 409)
      ids.set(value.id, kind); const data = clone(value); delete data.id
      records.push({ id: value.id, kind, data }); return data
    }
    const reference = (owner, target, expected, role) => {
      requireValue(ids.get(target) === expected, '来源关联不在当前项目或类型不符：' + String(target), 409)
      refs.push({ owner, target, role })
    }
    const scope = value => {
      const a = value.requirement_version_ids, b = value.requirementVersions
      if (a !== undefined && b !== undefined) requireValue(stable(a) === stable(b), '同一对象的两种需求范围字段冲突', 409)
      const values = array(a ?? b ?? [], '需求版本关联')
      requireValue(values.every(v => typeof v === 'string') && new Set(values).size === values.length, '需求版本关联重复或无效', 409)
      return clone(values)
    }
    for (const req of state.requirements) {
      const data = add('requirement', req); delete data.versions
      for (const version of array(req.versions, '需求版本')) {
        requireValue(!version.requirement_id || version.requirement_id === req.id, '需求版本被移至其他需求', 409)
        add('version', { ...version, requirement_id: req.id })
      }
    }
    for (const iteration of state.iterations) { const data = add('iteration', iteration); delete data.builds; data.requirement_version_ids = scope(iteration) }
    for (const iteration of state.iterations) for (const build of array(iteration.builds, '固定构建')) {
      requireValue(!build.iteration_id || build.iteration_id === iteration.id, '构建被移至其他迭代', 409)
      add('build', { ...build, iteration_id: iteration.id, requirement_version_ids: scope(build) })
    }
    for (const [list, kind] of [['tasks', 'task'], ['validations', 'validation'], ['decisions', 'decision'], ['deployments', 'deployment'], ['deliveries', 'delivery']]) {
      for (const value of state[list]) {
        const data = add(kind, value)
        if (value.requirementVersions !== undefined || value.requirement_version_ids !== undefined) data.requirement_version_ids = scope(value)
        if (value.build !== undefined) { requireValue(value.build_id === undefined || value.build_id === value.build, '固定构建字段冲突', 409); data.build_id = value.build }
      }
    }
    const builds = new Map(records.filter(r => r.kind === 'build').map(r => [r.id, r.data]))
    for (const record of records) {
      const data = record.data
      if (record.kind === 'version') reference(record.id, data.requirement_id, 'requirement', 'requirement')
      if (record.kind === 'build' || data.iteration_id) reference(record.id, data.iteration_id, 'iteration', 'iteration')
      for (const version of data.requirement_version_ids ?? []) reference(record.id, version, 'version', 'scope')
      for (const key of ['build_id', 'candidateBuild', 'actualBuild']) if (data[key]) reference(record.id, data[key], 'build', key === 'build_id' ? 'build' : key)
      const label = value => typeof value === 'string' && !!value.trim() || typeof value === 'number' && Number.isFinite(value)
      if (record.kind === 'iteration') requireValue(label(data.scopeVersion), '迭代缺少范围版本', 409)
      if (record.kind === 'build') requireValue(label(data.iterationScopeVersion), '构建缺少固定迭代范围版本', 409)
      if (record.kind === 'validation') {
        requireValue(builds.has(data.build_id), '验证缺少本项目固定构建', 409)
        requireValue((data.requirement_version_ids ?? []).every(id => builds.get(data.build_id).requirement_version_ids.includes(id)), '验证范围不属于所选固定构建', 409)
      }
    }
    if (!existsSync(project.root)) warnings.push(project.name + '：原件目录目前不存在，保留原路径；不会复制、扫描或重定位原件。')
    if (state.validations.some(v => ['通过', '部分通过'].includes(v.status) && v.actual_run !== true)) warnings.push(project.name + '：旧验证未记录actual_run，保留原结论与证据，不补造本次实际执行。')
    projects.push({ project, state, records, refs })
  }
  requireValue(Buffer.byteLength(JSON.stringify(source)) <= LIMIT, '导入记录合计超过64MiB', 413)
  return { source, projects, warnings }
}

function importedBatch(db, digest) {
  const exists = db.prepare("SELECT type FROM sqlite_master WHERE name='import_batches'").get()
  if (!exists) return null
  requireValue(exists.type === 'table', '导入批次结构未知，拒绝写入', 409)
  const columns = db.prepare('PRAGMA table_info(import_batches)').all().map(row => row.name)
  requireValue(['digest', 'format', 'source_path', 'created_at', 'backup', 'payload'].every(c => columns.includes(c)), '导入批次结构未知，拒绝写入', 409)
  return db.prepare('SELECT * FROM import_batches WHERE digest=?').get(digest)
}

export class Importer {
  constructor(store) { this.store = store; this.previews = new Map() }
  read(path, format) {
    requireValue(['web-sqlite', 'legacy-json'].includes(format), '请选择明确的导入格式')
    requireValue(typeof path === 'string' && isAbsolute(path), '请指定导入来源的绝对路径')
    const actual = noLinks(path)
    requireValue(actual !== resolve(this.store.path), '不能把当前插件数据库作为导入来源', 409)
    try { return prepared(format === 'web-sqlite' ? sqliteSource(actual) : legacySource(actual)) }
    catch (error) { if (error instanceof WorkshopError) throw error; throw new WorkshopError('来源结构或内容无效：' + error.message, 409) }
  }
  preview({ path, format } = {}) {
    validateDatabase(this.store.db)
    const result = this.read(path, format), digest = hash(stable(result.source))
    for (const [key, value] of this.previews) if (value.expires <= Date.now()) this.previews.delete(key)
    requireValue(this.previews.size < 100, '导入预览过多，请稍后重试', 429)
    const token = randomUUID(), expires = Date.now() + 600000
    this.previews.set(token, { path, format, digest, expires })
    return { token, digest, expires_at: new Date(expires).toISOString(), projects: result.projects.map(({ project, state, records }) => ({ id: project.id, name: project.name, root: project.root, revision: state.revision, counts: { ...Object.fromEntries(COLLECTIONS.map(k => [k, state[k].length])), requirement_versions: records.filter(r => r.kind === 'version').length, builds: records.filter(r => r.kind === 'build').length } })), warnings: result.warnings }
  }
  commit({ token, digest } = {}) {
    validateDatabase(this.store.db)
    const preview = this.previews.get(token)
    requireValue(preview && preview.expires > Date.now() && digest === preview.digest, '导入预览不存在、已过期或摘要不符，请重新预览', 409)
    const result = this.read(preview.path, preview.format)
    requireValue(hash(stable(result.source)) === digest, '导入来源已变化，请重新预览；没有写入项目记录', 409)
    if (importedBatch(this.store.db, digest)) return this.store.snapshot()
    for (const { project } of result.projects) requireValue(!this.store.db.prepare('SELECT id FROM projects WHERE id=? OR root=?').get(project.id, project.root), '项目标识或目录已存在，整批导入停止：' + project.name, 409)
    const backup = this.store.backup(), db = this.store.db
    db.exec('BEGIN IMMEDIATE')
    try {
      if (importedBatch(db, digest)) { db.exec('COMMIT'); return this.store.snapshot() }
      db.exec(`CREATE TABLE IF NOT EXISTS import_batches (digest TEXT PRIMARY KEY,format TEXT NOT NULL,source_path TEXT NOT NULL,created_at TEXT NOT NULL,backup TEXT NOT NULL,payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS import_history (digest TEXT NOT NULL,project_id TEXT NOT NULL,registry TEXT NOT NULL,state TEXT NOT NULL,PRIMARY KEY(digest,project_id),FOREIGN KEY(digest) REFERENCES import_batches(digest),FOREIGN KEY(project_id) REFERENCES projects(id));`)
      const at = new Date().toISOString()
      db.prepare('INSERT INTO import_batches VALUES(?,?,?,?,?,?)').run(digest, preview.format, preview.path, at, JSON.stringify(backup), JSON.stringify(result.source))
      for (const { project, state, records, refs } of result.projects) {
        requireValue(!db.prepare('SELECT id FROM projects WHERE id=? OR root=?').get(project.id, project.root), '项目标识或目录已存在，整批导入停止：' + project.name, 409)
        db.prepare('INSERT INTO projects(id,name,root,archived,revision,context,created_at) VALUES(?,?,?,?,?,?,?)').run(project.id, project.name, project.root, project.archived ? 1 : 0, state.revision, JSON.stringify(state.context ?? {}), at)
        for (const record of records) db.prepare('INSERT INTO records(project_id,id,kind,data,created_at) VALUES(?,?,?,?,?)').run(project.id, record.id, record.kind, JSON.stringify(record.data), at)
        for (const ref of refs) db.prepare('INSERT OR IGNORE INTO record_refs VALUES(?,?,?,?)').run(project.id, ref.owner, ref.target, ref.role)
        db.prepare('INSERT INTO import_history VALUES(?,?,?,?)').run(digest, project.id, JSON.stringify(project), JSON.stringify(state))
        this.store.audit(project.id, state.revision, 'import.confirmed', null, { digest, format: preview.format, source_revision: state.revision, original_activity_count: state.activity.length, backup })
      }
      requireValue(db.prepare('PRAGMA foreign_key_check').all().length === 0, '导入后关联检查失败，整批回滚', 409)
      db.exec('COMMIT')
      return this.store.snapshot()
    } catch (error) { try { db.exec('ROLLBACK') } catch {} if (error instanceof WorkshopError) throw error; throw new WorkshopError('导入失败，整批已回滚；保留原件和导入前备份：' + error.message, 409) }
  }
}
