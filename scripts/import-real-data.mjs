import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import * as XLSX from 'xlsx'

XLSX.set_fs(fs)

const SOURCE_FILE = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(process.cwd(), '..', '工作簿3.xlsx')
const OUTPUT_DIR = path.resolve(process.cwd(), 'public', 'data')
const EXPECTED = {
  majors: 4949,
  groups: 551,
  schools: 91,
  jointGroups: 122,
  estimatedRanks: 4949,
  groupsWithMultipleEstimatedRanks: 331,
  scoreGroups: { 2025: 528, 2024: 507, 2023: 407 },
}

const P = {
  year: '年份',
  source: '生源地',
  batch: '批次',
  subject: '科类',
  planCategory: '计划类别',
  schoolCode: '院校代码',
  schoolName: '院校名称',
  groupCode: '院校专业组代码',
  majorCode: '专业代码',
  majorName: '专业名称',
  majorFullName: '专业全称',
  majorRemarks: '专业备注',
  selection: '选科要求',
  level: '专业层次',
  planCount: '计划人数',
  duration: '学制',
  tuition: '学费',
  groupMajors: '组内专业',
  groupPlanCount: '专业组计划人数',
  groupMajorCount: '组内专业数',
  groupCleanliness: '专业组干净度',
  category: '门类',
  majorCategory: '专业类',
  estimatedRank: '26年预估位次',
  isNew: '是否新增',
  groupAdmitted2025: '专业组录取人数1',
  groupMinScore2025: '专业组最低分1',
  groupMinRank2025: '专业组最低位次1',
  province: '所在省',
  city: '城市',
  schoolTags: '院校标签',
  schoolLevel: '本科/专科',
  affiliation: '隶属单位',
  schoolCategory: '类型',
  schoolType: '公私性质',
  admissionRules: '录取规则',
  charter: '招生章程',
}

const HISTORY_COLUMNS = {
  2025: {
    admittedCount: '录取人数1', minScore: '最低分1', minRank: '最低位次1',
    averageScore: '平均分1', averageRank: '平均位次1', maxScore: '最高分1', maxRank: '最高位次1',
    previousBatch: '老批次1', historicalPlanCount: '计划人数结果1',
  },
  2024: {
    admittedCount: '录取人数2', minScore: '最低分2', minRank: '最低位次2',
    averageScore: '平均分2', averageRank: '平均位次2', maxScore: '最高分2', maxRank: '最高位次2',
    previousBatch: '老批次2', historicalPlanCount: '计划人数结果2',
  },
  2023: {
    admittedCount: '录取人数3', minScore: '最低分3', minRank: '最低位次3',
    averageScore: '平均分3', averageRank: '平均位次3', maxScore: '最高分3', maxRank: '最高位次3',
    previousBatch: '老批次3', historicalPlanCount: '计划人数结果3',
  },
}

const PLAN_HEADERS = [
  'year', 'subject', 'school_code', 'school_name', 'group_code', 'school_type', 'city',
  'major_name', 'direction', 'plan_count', 'tuition', 'joint_program', 'partner_school', 'remarks',
  'major_code', 'major_full_name', 'selection_requirement', 'duration', 'group_plan_count',
  'group_major_count', 'group_cleanliness', 'estimated_rank_2026', 'is_new',
  'group_admitted_count_2025', 'group_min_score_2025', 'group_min_rank_2025',
  ...[2025, 2024, 2023].flatMap((year) => [
    `admitted_count_${year}`, `min_score_${year}`, `min_rank_${year}`,
    `average_score_${year}`, `average_rank_${year}`, `max_score_${year}`, `max_rank_${year}`,
    `previous_batch_${year}`, `historical_plan_count_${year}`,
  ]),
]
const SCORE_HEADERS = [
  'year', 'subject', 'school_code', 'school_name', 'group_code', 'min_score', 'min_rank',
  'source_method', 'data_basis', 'remarks',
]
const SCHOOL_HEADERS = [
  'school_code', 'school_name', 'school_type', 'city', 'region', 'featured_majors',
  'joint_program', 'website', 'remarks', 'school_tags', 'school_level', 'school_category',
  'affiliation', 'admission_rules', 'charter',
]

const directionRules = [
  ['计算机', /计算机|软件|人工智能|大数据技术|云计算|信息安全/],
  ['护理', /护理|助产/],
  ['铁路', /铁道|铁路|轨道交通|动车/],
  ['电力', /电力|发电|输配电|供用电|电气/],
  ['财经', /会计|财务|金融|经济|商务|贸易|审计|税务/],
  ['学前教育', /学前教育/],
  ['建筑', /建筑|工程造价|建设工程/],
  ['机械', /机械|机电|数控|模具|工业机器人/],
  ['旅游', /旅游|酒店|导游/],
]

function text(value) {
  return String(value ?? '').replace(/^\uFEFF/, '').trim()
}

function number(value) {
  const source = text(value).replace(/,/g, '')
  if (!source) return undefined
  const parsed = Number(source)
  return Number.isFinite(parsed) ? parsed : undefined
}

function numericOrBlank(value) {
  return number(value) ?? ''
}

function unique(values) {
  return [...new Set(values.filter(Boolean))]
}

function classifyDirection(value) {
  const source = text(value)
  return unique(directionRules.filter(([, pattern]) => pattern.test(source)).map(([name]) => name)).join('|') || '其他'
}

function extractPartner(value) {
  return text(value).match(/与([^；;,，（）()]+?)(?:联合培养|合作)/)?.[1]?.trim() || ''
}

function isJointProgram(row) {
  const context = [row[P.majorFullName], row[P.majorName], row[P.majorRemarks]].map(text).join(' ')
  return text(row[P.planCategory]) === '专本联合培养' || context.includes('专本联合培养')
}

function groupKey(row) {
  return `${row.subject}:${row.group_code}`
}

function majorKey(row) {
  return `${groupKey(row)}:${row.major_code}`
}

function sortRows(rows, fields) {
  const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })
  return rows.sort((left, right) => {
    for (const field of fields) {
      const result = collator.compare(text(left[field]), text(right[field]))
      if (result) return result
    }
    return 0
  })
}

function requireCondition(condition, message) {
  if (!condition) throw new Error(`数据校验失败：${message}`)
}

function writeCsv(directory, fileName, headers, rows) {
  const values = [headers, ...rows.map((row) => headers.map((header) => row[header] ?? ''))]
  const sheet = XLSX.utils.aoa_to_sheet(values)
  fs.writeFileSync(path.join(directory, fileName), `\uFEFF${XLSX.utils.sheet_to_csv(sheet)}`, 'utf8')
}

function verifyCsv(directory, fileName, headers, expectedRows) {
  const content = fs.readFileSync(path.join(directory, fileName), 'utf8').replace(/^\uFEFF/, '')
  const csvWorkbook = XLSX.read(content, { type: 'string' })
  const sheet = csvWorkbook.Sheets[csvWorkbook.SheetNames[0]]
  const values = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })
  requireCondition(JSON.stringify(values[0]) === JSON.stringify(headers), `${fileName} 表头不匹配`)
  requireCondition(values.length - 1 === expectedRows, `${fileName} 应为 ${expectedRows} 行，实际 ${values.length - 1} 行`)
}

function safeCleanup(transactionDirectory) {
  const resolved = path.resolve(transactionDirectory)
  requireCondition(path.dirname(resolved) === OUTPUT_DIR && path.basename(resolved).startsWith('.import-'), '临时目录越界')
  if (fs.existsSync(resolved)) fs.rmSync(resolved, { recursive: true, force: true })
}

function commitFiles(transactionDirectory, fileNames) {
  const backupDirectory = path.join(transactionDirectory, 'backup')
  fs.mkdirSync(backupDirectory)
  const backedUp = []
  const installed = []
  try {
    for (const fileName of fileNames) {
      const destination = path.join(OUTPUT_DIR, fileName)
      const staged = path.join(transactionDirectory, fileName)
      const backup = path.join(backupDirectory, fileName)
      if (fs.existsSync(destination)) {
        fs.renameSync(destination, backup)
        backedUp.push(fileName)
      }
      fs.renameSync(staged, destination)
      installed.push(fileName)
    }
  } catch (error) {
    for (const fileName of installed.reverse()) {
      const destination = path.join(OUTPUT_DIR, fileName)
      if (fs.existsSync(destination)) fs.rmSync(destination, { force: true })
    }
    for (const fileName of backedUp.reverse()) {
      const backup = path.join(backupDirectory, fileName)
      const destination = path.join(OUTPUT_DIR, fileName)
      if (fs.existsSync(backup)) fs.renameSync(backup, destination)
    }
    throw error
  }
}

requireCondition(fs.existsSync(SOURCE_FILE), `找不到工作簿 ${path.basename(SOURCE_FILE)}`)
requireCondition(['.xlsx', '.xls'].includes(path.extname(SOURCE_FILE).toLowerCase()), '输入必须是 Excel 工作簿')
fs.mkdirSync(OUTPUT_DIR, { recursive: true })

const workbook = XLSX.readFile(SOURCE_FILE, { dense: true })
requireCondition(workbook.SheetNames.length > 0, '工作簿不包含工作表')
const sourceSheetName = workbook.SheetNames[0]
const sourceRows = XLSX.utils.sheet_to_json(workbook.Sheets[sourceSheetName], { range: 1, defval: '', raw: false })
const requiredColumns = [
  P.year, P.source, P.batch, P.subject, P.schoolCode, P.schoolName, P.groupCode, P.majorCode,
  P.majorName, P.majorFullName, P.level, P.planCount, P.groupPlanCount, P.groupMajorCount,
  P.estimatedRank, P.province, P.city, P.schoolType,
]
const availableColumns = new Set(Object.keys(sourceRows[0] || {}))
const missingColumns = requiredColumns.filter((column) => !availableColumns.has(column))
requireCondition(missingColumns.length === 0, `缺少必需字段：${missingColumns.join('、')}`)

const targetSourceRows = sourceRows.filter((row) =>
  text(row[P.year]) === '2026'
  && text(row[P.source]) === '湖北'
  && text(row[P.batch]) === '专科批'
  && text(row[P.level]) === '专科'
  && text(row[P.province]) === '湖北'
  && ['物理', '历史'].includes(text(row[P.subject]))
  && (number(row[P.planCount]) || 0) > 0,
)

const planRows = targetSourceRows.map((row) => {
  const context = [
    row[P.majorFullName], row[P.majorName], row[P.majorRemarks],
    row[P.category], row[P.majorCategory],
  ].map(text).join(' ')
  const joint = isJointProgram(row)
  const result = {
    year: 2026,
    subject: text(row[P.subject]),
    school_code: text(row[P.schoolCode]),
    school_name: text(row[P.schoolName]),
    group_code: text(row[P.groupCode]),
    school_type: text(row[P.schoolType]),
    city: text(row[P.city]),
    major_name: text(row[P.majorName]),
    direction: classifyDirection(context),
    plan_count: numericOrBlank(row[P.planCount]),
    tuition: numericOrBlank(row[P.tuition]),
    joint_program: joint ? '是' : '否',
    partner_school: joint ? extractPartner(row[P.majorRemarks] || row[P.majorFullName]) : '',
    remarks: text(row[P.majorRemarks]),
    major_code: text(row[P.majorCode]),
    major_full_name: text(row[P.majorFullName]),
    selection_requirement: text(row[P.selection]),
    duration: numericOrBlank(row[P.duration]),
    group_plan_count: numericOrBlank(row[P.groupPlanCount]),
    group_major_count: numericOrBlank(row[P.groupMajorCount]),
    group_cleanliness: text(row[P.groupCleanliness]),
    estimated_rank_2026: numericOrBlank(row[P.estimatedRank]),
    is_new: text(row[P.isNew]) ? '是' : '否',
    group_admitted_count_2025: numericOrBlank(row[P.groupAdmitted2025]),
    group_min_score_2025: numericOrBlank(row[P.groupMinScore2025]),
    group_min_rank_2025: numericOrBlank(row[P.groupMinRank2025]),
  }
  for (const year of [2025, 2024, 2023]) {
    const columns = HISTORY_COLUMNS[year]
    result[`admitted_count_${year}`] = numericOrBlank(row[columns.admittedCount])
    result[`min_score_${year}`] = numericOrBlank(row[columns.minScore])
    result[`min_rank_${year}`] = numericOrBlank(row[columns.minRank])
    result[`average_score_${year}`] = numericOrBlank(row[columns.averageScore])
    result[`average_rank_${year}`] = numericOrBlank(row[columns.averageRank])
    result[`max_score_${year}`] = numericOrBlank(row[columns.maxScore])
    result[`max_rank_${year}`] = numericOrBlank(row[columns.maxRank])
    result[`previous_batch_${year}`] = text(row[columns.previousBatch])
    result[`historical_plan_count_${year}`] = numericOrBlank(row[columns.historicalPlanCount])
  }
  return result
})

const validationErrors = []
const majorKeys = new Set()
for (const row of planRows) {
  for (const field of ['subject', 'school_code', 'school_name', 'group_code', 'major_code', 'major_name', 'major_full_name', 'selection_requirement']) {
    if (!text(row[field])) validationErrors.push(`${majorKey(row)} 缺少 ${field}`)
  }
  if (!/^[A-Z]\d{3}$/.test(row.school_code)) validationErrors.push(`${majorKey(row)} 院校代码不合法`)
  if (!/^[A-Z]\d{5}$/.test(row.group_code)) validationErrors.push(`${majorKey(row)} 专业组代码不合法`)
  if (!(row.plan_count > 0 && Number.isInteger(row.plan_count))) validationErrors.push(`${majorKey(row)} 计划人数不合法`)
  if (!(row.group_plan_count > 0 && Number.isInteger(row.group_plan_count))) validationErrors.push(`${majorKey(row)} 专业组计划人数不合法`)
  if (!(row.group_major_count > 0 && Number.isInteger(row.group_major_count))) validationErrors.push(`${majorKey(row)} 组内专业数不合法`)
  if (!(row.estimated_rank_2026 > 0 && Number.isInteger(row.estimated_rank_2026))) validationErrors.push(`${majorKey(row)} 2026 预估位次不合法`)
  if (majorKeys.has(majorKey(row))) validationErrors.push(`${majorKey(row)} 专业唯一键重复`)
  majorKeys.add(majorKey(row))
  for (const year of [2025, 2024, 2023]) {
    const rank = row[`min_rank_${year}`]
    const score = row[`min_score_${year}`]
    if (rank !== '' && (!(rank > 0) || !Number.isInteger(rank))) validationErrors.push(`${majorKey(row)} ${year} 最低位次不合法`)
    if (rank !== '' && !(score >= 100 && score <= 750)) validationErrors.push(`${majorKey(row)} ${year} 最低分未与位次成对`)
  }
}

const groupRows = new Map()
for (const row of planRows) {
  const key = groupKey(row)
  if (!groupRows.has(key)) groupRows.set(key, [])
  groupRows.get(key).push(row)
}

let groupConsistencyErrors = 0
let planCountTotal = 0
let declaredGroupPlanTotal = 0
let groupsWithMultipleEstimatedRanks = 0
for (const [key, rows] of groupRows) {
  const invariantFields = [
    'school_code', 'school_name', 'group_plan_count', 'group_major_count', 'group_cleanliness',
    'group_admitted_count_2025', 'group_min_score_2025', 'group_min_rank_2025',
  ]
  for (const field of invariantFields) {
    if (new Set(rows.map((row) => text(row[field]))).size !== 1) {
      validationErrors.push(`${key} 组内 ${field} 不一致`)
      groupConsistencyErrors += 1
    }
  }
  const actualPlanCount = rows.reduce((sum, row) => sum + row.plan_count, 0)
  const declaredPlanCount = rows[0].group_plan_count
  if (actualPlanCount !== declaredPlanCount) {
    validationErrors.push(`${key} 专业计划合计 ${actualPlanCount} 与组计划 ${declaredPlanCount} 不一致`)
    groupConsistencyErrors += 1
  }
  if (rows.length !== rows[0].group_major_count) {
    validationErrors.push(`${key} 实际专业数 ${rows.length} 与组内专业数 ${rows[0].group_major_count} 不一致`)
    groupConsistencyErrors += 1
  }
  if (new Set(rows.map((row) => row.estimated_rank_2026)).size > 1) groupsWithMultipleEstimatedRanks += 1
  planCountTotal += actualPlanCount
  declaredGroupPlanTotal += declaredPlanCount
}

const schoolGroups = new Map()
for (let index = 0; index < planRows.length; index += 1) {
  const plan = planRows[index]
  const source = targetSourceRows[index]
  if (!schoolGroups.has(plan.school_code)) schoolGroups.set(plan.school_code, { planRows: [], sourceRows: [] })
  schoolGroups.get(plan.school_code).planRows.push(plan)
  schoolGroups.get(plan.school_code).sourceRows.push(source)
}

const schoolRows = [...schoolGroups.entries()].map(([schoolCode, group]) => {
  const firstPlan = group.planRows[0]
  const firstSource = group.sourceRows[0]
  for (const [fieldName, sourceField] of [
    ['school_name', P.schoolName], ['school_type', P.schoolType], ['city', P.city], ['school_tags', P.schoolTags],
    ['school_level', P.schoolLevel], ['school_category', P.schoolCategory], ['affiliation', P.affiliation],
    ['admission_rules', P.admissionRules], ['charter', P.charter],
  ]) {
    if (new Set(group.sourceRows.map((row) => text(row[sourceField]))).size !== 1) {
      validationErrors.push(`${schoolCode} 院校字段 ${fieldName} 不一致`)
    }
  }
  return {
    school_code: schoolCode,
    school_name: firstPlan.school_name,
    school_type: firstPlan.school_type,
    city: firstPlan.city,
    region: firstPlan.city === '武汉' ? '武汉' : '省内其他',
    featured_majors: unique(group.planRows.flatMap((row) => row.direction.split('|')).filter((item) => item !== '其他')).join('|'),
    joint_program: group.planRows.some((row) => row.joint_program === '是') ? '是' : '否',
    website: '',
    remarks: '数据来自权威工作簿中的2026年湖北专科批招生计划',
    school_tags: text(firstSource[P.schoolTags]),
    school_level: text(firstSource[P.schoolLevel]),
    school_category: text(firstSource[P.schoolCategory]),
    affiliation: text(firstSource[P.affiliation]),
    admission_rules: text(firstSource[P.admissionRules]),
    charter: text(firstSource[P.charter]),
  }
})

function makeScoreRows(year) {
  const rows = []
  for (const plans of groupRows.values()) {
    let representative
    if (year === 2025) {
      representative = plans[0]
      if (!(representative.group_min_rank_2025 > 0)) continue
      requireCondition(representative.group_min_score_2025 >= 100 && representative.group_min_score_2025 <= 750, `${groupKey(representative)} 2025 组级分数与位次未成对`)
      rows.push({
        year,
        subject: representative.subject,
        school_code: representative.school_code,
        school_name: representative.school_name,
        group_code: representative.group_code,
        min_score: representative.group_min_score_2025,
        min_rank: representative.group_min_rank_2025,
        source_method: 'workbook_group_direct',
        data_basis: '工作簿2025年专业组最低分/最低位次直接值',
        remarks: '专业组级直接值',
      })
      continue
    }
    representative = plans
      .filter((row) => row[`min_rank_${year}`] > 0 && row[`min_score_${year}`] >= 100 && row[`min_score_${year}`] <= 750)
      .sort((left, right) =>
        right[`min_rank_${year}`] - left[`min_rank_${year}`]
        || left[`min_score_${year}`] - right[`min_score_${year}`]
        || text(left.major_code).localeCompare(text(right.major_code), 'zh-CN', { numeric: true }),
      )[0]
    if (!representative) continue
    rows.push({
      year,
      subject: representative.subject,
      school_code: representative.school_code,
      school_name: representative.school_name,
      group_code: representative.group_code,
      min_score: representative[`min_score_${year}`],
      min_rank: representative[`min_rank_${year}`],
      source_method: 'major_history_group_max_rank',
      data_basis: `当前2026专业组内取${year}年专业历史最低位次最大记录，分数与位次来自同一专业行`,
      remarks: '专业历史汇总参考值，不等同于官方同代码专业组投档线',
    })
  }
  return sortRows(rows, ['subject', 'school_code', 'group_code'])
}

const scoreOutputs = {
  2025: makeScoreRows(2025),
  2024: makeScoreRows(2024),
  2023: makeScoreRows(2023),
}
const jointGroupCount = [...groupRows.values()].filter((rows) => rows.some((row) => row.joint_program === '是')).length
const estimatedRankCount = planRows.filter((row) => row.estimated_rank_2026 > 0).length

requireCondition(validationErrors.length === 0, `${validationErrors.length} 个问题；${validationErrors.slice(0, 8).join('；')}`)
requireCondition(planRows.length === EXPECTED.majors, `专业行应为 ${EXPECTED.majors}，实际 ${planRows.length}`)
requireCondition(groupRows.size === EXPECTED.groups, `专业组应为 ${EXPECTED.groups}，实际 ${groupRows.size}`)
requireCondition(schoolRows.length === EXPECTED.schools, `院校应为 ${EXPECTED.schools}，实际 ${schoolRows.length}`)
requireCondition(jointGroupCount === EXPECTED.jointGroups, `联合培养组应为 ${EXPECTED.jointGroups}，实际 ${jointGroupCount}`)
requireCondition(estimatedRankCount === EXPECTED.estimatedRanks, `有效2026预估位次应为 ${EXPECTED.estimatedRanks}，实际 ${estimatedRankCount}`)
requireCondition(groupsWithMultipleEstimatedRanks === EXPECTED.groupsWithMultipleEstimatedRanks, `组内多预估位次组应为 ${EXPECTED.groupsWithMultipleEstimatedRanks}，实际 ${groupsWithMultipleEstimatedRanks}`)
for (const year of [2025, 2024, 2023]) {
  requireCondition(scoreOutputs[year].length === EXPECTED.scoreGroups[year], `${year}年历史覆盖应为 ${EXPECTED.scoreGroups[year]} 组，实际 ${scoreOutputs[year].length}`)
}

sortRows(planRows, ['subject', 'school_code', 'group_code', 'major_code'])
sortRows(schoolRows, ['school_code'])

const sourceHash = crypto.createHash('sha256').update(fs.readFileSync(SOURCE_FILE)).digest('hex')
const report = {
  generatedAt: new Date().toISOString(),
  source: {
    fileName: path.basename(SOURCE_FILE),
    sha256: sourceHash,
    sheetName: sourceSheetName,
    sourceRows: sourceRows.length,
  },
  policy: '工作簿为计划、院校、2026预估位次及2023–2025录取数据的唯一来源；不与旧历史投档数据合并',
  filters: {
    year: 2026,
    source: '湖北',
    batch: '专科批',
    level: '专科',
    schoolProvince: '湖北',
    subjects: ['物理', '历史'],
    positivePlanCountOnly: true,
  },
  plans: {
    importedMajorRows: planRows.length,
    groups: groupRows.size,
    schools: schoolRows.length,
    jointGroups: jointGroupCount,
    estimatedRankRows: estimatedRankCount,
    groupsWithMultipleEstimatedRanks,
    planCountTotal,
  },
  scores: {
    2025: { rows: scoreOutputs[2025].length, coverageGroups: scoreOutputs[2025].length, totalGroups: groupRows.size, sourceMethod: 'workbook_group_direct' },
    2024: { rows: scoreOutputs[2024].length, coverageGroups: scoreOutputs[2024].length, totalGroups: groupRows.size, sourceMethod: 'major_history_group_max_rank' },
    2023: { rows: scoreOutputs[2023].length, coverageGroups: scoreOutputs[2023].length, totalGroups: groupRows.size, sourceMethod: 'major_history_group_max_rank' },
  },
  ranks: {
    preserved: true,
    files: ['ranks_2026_physics.csv', 'ranks_2026_history.csv'],
    source: '现有一分一段数据，不是本次工作簿来源',
    usage: '仅用于用户未填位次时由分数辅助换算',
  },
  validation: {
    passed: true,
    requiredFieldErrors: 0,
    duplicateMajorKeys: planRows.length - majorKeys.size,
    groupConsistencyErrors,
    planCountTotal,
    declaredGroupPlanTotal,
    expected: EXPECTED,
  },
}

const outputFiles = [
  'plans_2026.csv', 'scores_2025.csv', 'scores_2024.csv', 'scores_2023.csv',
  'schools.csv', 'import_report.json',
]
const transactionDirectory = path.join(OUTPUT_DIR, `.import-${process.pid}-${Date.now()}`)
fs.mkdirSync(transactionDirectory)

try {
  writeCsv(transactionDirectory, 'plans_2026.csv', PLAN_HEADERS, planRows)
  writeCsv(transactionDirectory, 'scores_2025.csv', SCORE_HEADERS, scoreOutputs[2025])
  writeCsv(transactionDirectory, 'scores_2024.csv', SCORE_HEADERS, scoreOutputs[2024])
  writeCsv(transactionDirectory, 'scores_2023.csv', SCORE_HEADERS, scoreOutputs[2023])
  writeCsv(transactionDirectory, 'schools.csv', SCHOOL_HEADERS, schoolRows)
  fs.writeFileSync(path.join(transactionDirectory, 'import_report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8')

  verifyCsv(transactionDirectory, 'plans_2026.csv', PLAN_HEADERS, planRows.length)
  verifyCsv(transactionDirectory, 'scores_2025.csv', SCORE_HEADERS, scoreOutputs[2025].length)
  verifyCsv(transactionDirectory, 'scores_2024.csv', SCORE_HEADERS, scoreOutputs[2024].length)
  verifyCsv(transactionDirectory, 'scores_2023.csv', SCORE_HEADERS, scoreOutputs[2023].length)
  verifyCsv(transactionDirectory, 'schools.csv', SCHOOL_HEADERS, schoolRows.length)

  commitFiles(transactionDirectory, outputFiles)
} finally {
  safeCleanup(transactionDirectory)
}

console.log(JSON.stringify(report, null, 2))
