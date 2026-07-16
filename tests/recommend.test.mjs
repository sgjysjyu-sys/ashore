import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildMajorKey,
  classifyByRank,
  generateRecommendations,
  resolveUserRank,
  scoreToRank,
} from '../src/utils/recommend.js'

const plan = (overrides = {}) => ({
  year: '2026',
  subject: '物理',
  school_code: 'C001',
  school_name: '示例职业学院',
  group_code: 'C00101',
  school_type: '公办',
  city: '武汉',
  major_code: '01',
  major_name: '计算机应用技术',
  major_full_name: '计算机应用技术',
  direction: '计算机',
  plan_count: '10',
  group_plan_count: '20',
  tuition: '5000',
  joint_program: '否',
  estimated_rank_2026: '1100',
  is_new: '否',
  admitted_count_2025: '10',
  min_score_2025: '300',
  min_rank_2025: '1000',
  admitted_count_2024: '8',
  min_score_2024: '290',
  min_rank_2024: '1050',
  ...overrides,
})

const data = (plans, overrides = {}) => ({
  plans,
  scores2025: [{ subject: '物理', group_code: 'C00101', min_score: '300', min_rank: '1000' }],
  scores2024: [],
  scores2023: [],
  ranksPhysics: [{ subject: '物理', score: '300', rank_from: '999', rank_to: '1000' }],
  ranksHistory: [],
  ...overrides,
})

const preferences = (overrides = {}) => ({
  subject: '物理',
  score: '',
  rank: '1000',
  schoolType: '不限',
  city: '不限',
  direction: '',
  jointOnly: false,
  ...overrides,
})

test('专业唯一键由科目、专业组代码和专业代码组成', () => {
  assert.equal(buildMajorKey(plan()), '物理:C00101:01')
})

test('兼容工作簿原始的新增标记', () => {
  const result = generateRecommendations(
    data([plan({ is_new: '新增', admitted_count_2024: '', min_score_2024: '', min_rank_2024: '' })]),
    preferences(),
  )

  assert.equal(result.items[0].representativeMajor.isNew, true)
  assert.equal(result.items[0].confidence, '低')
  assert.ok(result.items[0].risks.includes('新增专业'))
})

test('同组采用最大专业预估位次，并按专业代码确定同位次代表专业', () => {
  const result = generateRecommendations(data([
    plan({ major_code: '02', major_name: '软件技术', estimated_rank_2026: '1250' }),
    plan({ major_code: '01', major_name: '计算机应用技术', estimated_rank_2026: '1250' }),
    plan({ major_code: '03', major_name: '人工智能技术应用', estimated_rank_2026: '900' }),
  ]), preferences())

  assert.equal(result.items.length, 1)
  assert.equal(result.items[0].referenceRank, 1250)
  assert.equal(result.items[0].estimatedRankMin, 900)
  assert.equal(result.items[0].estimatedRankMax, 1250)
  assert.equal(result.items[0].representativeMajor.majorCode, '01')
  assert.equal(result.items[0].matchedMajors.length, 3)
  assert.ok(result.items[0].risks.includes('组内专业位次跨度大'))
})

test('选择方向后只使用匹配专业计算专业组参考位次', () => {
  const result = generateRecommendations(data([
    plan({ major_code: '01', major_name: '计算机应用技术', direction: '计算机', estimated_rank_2026: '1000' }),
    plan({ major_code: '02', major_name: '护理', major_full_name: '护理', direction: '护理', estimated_rank_2026: '1800' }),
  ]), preferences({ direction: '计算机' }))

  assert.equal(result.items[0].referenceRank, 1000)
  assert.equal(result.items[0].matchedMajors.length, 1)
  assert.equal(result.items[0].representativeMajor.majorName, '计算机应用技术')
})

test('组计划较多时仍提示代表专业的小计划风险', () => {
  const result = generateRecommendations(data([
    plan({ major_code: '01', plan_count: '2', group_plan_count: '119', estimated_rank_2026: '1100' }),
    plan({ major_code: '02', major_name: '软件技术', plan_count: '117', group_plan_count: '119', estimated_rank_2026: '900' }),
  ]), preferences())

  assert.equal(result.items[0].representativeMajor.majorCode, '01')
  assert.ok(result.items[0].risks.includes('代表专业计划较少'))
})

test('位次分类边界稳定且低于负百分之二十时排除', () => {
  assert.equal(classifyByRank(1000, 799), undefined)
  assert.equal(classifyByRank(1000, 800), '冲一冲')
  assert.equal(classifyByRank(1000, 949), '冲一冲')
  assert.equal(classifyByRank(1000, 950), '稳一稳')
  assert.equal(classifyByRank(1000, 1050), '稳一稳')
  assert.equal(classifyByRank(1000, 1051), '保一保')
  assert.equal(classifyByRank(1000, 1250), '保一保')
  assert.equal(classifyByRank(1000, 1251), '兜底')
})

test('显式位次优先于分数换算结果', () => {
  const result = generateRecommendations(
    data([plan({ estimated_rank_2026: '2200' })]),
    preferences({ rank: '2000', score: '300' }),
  )

  assert.equal(result.userRank, 2000)
  assert.equal(result.rankSource, '用户输入')
  assert.equal(result.items[0].category, '保一保')
})

test('未填写位次时优先按可靠的 2026 精确分数换算', () => {
  const result = generateRecommendations(
    data([plan({ estimated_rank_2026: '1100' })]),
    preferences({ rank: '', score: '300' }),
  )

  assert.equal(result.userRank, 1000)
  assert.equal(result.rankSource, '2026 一分一段精确值')
  assert.equal(result.rankMethod, 'exact-2026')
  assert.throws(
    () => generateRecommendations(data([plan()]), preferences({ rank: '', score: '301' })),
    /缺少可靠的一分一段记录/,
  )
})

const rankRow = (score, rank, overrides = {}) => ({
  subject: '物理',
  score: String(score),
  score_max: String(score),
  rank_from: String(rank),
  rank_to: String(rank),
  ...overrides,
})

const calibratedHistory = (overrides = {}) => ({
  2023: {
    physics: [rankRow(280, 1000), rankRow(300, 800), rankRow(320, 600)],
  },
  2024: {
    physics: [rankRow(280, 1100), rankRow(300, 900), rankRow(320, 700)],
  },
  2025: {
    physics: [rankRow(280, 900), rankRow(300, 700), rankRow(320, 500)],
  },
  ...overrides,
})

test('scoreToRank 保持精确匹配接口并忽略异常记录', () => {
  const rows = [
    rankRow(300, 999, { quality: 'anomalous' }),
    rankRow(300, 1000),
    rankRow(301, 980, { remarks: '累计人数异常' }),
  ]
  assert.equal(scoreToRank(300, '物理', rows), 1000)
  assert.equal(scoreToRank(301, '物理', rows), undefined)
  assert.equal(scoreToRank(300.5, '物理', rows), undefined)
})

test('显式位次解析结果优先且不受分数数据影响', () => {
  const result = resolveUserRank(
    data([], { ranksPhysics: [rankRow(300, 1000)] }),
    preferences({ rank: '1234', score: '300' }),
  )
  assert.deepEqual(result, {
    rank: 1234,
    source: '用户输入',
    method: 'explicit',
    rangeMin: 1234,
    rangeMax: 1234,
    confidence: '高',
    estimated: false,
  })
})

test('精确记录异常时跳过该行并使用可靠锚点短距插值', () => {
  const result = resolveUserRank(
    data([], {
      ranksPhysics: [
        rankRow(300, 1000),
        rankRow(301, 999, { quality: 'abnormal' }),
        rankRow(304, 800),
      ],
    }),
    preferences({ rank: '', score: '301' }),
  )

  assert.equal(result.rank, 950)
  assert.equal(result.source, '2026 一分一段短距插值')
  assert.equal(result.method, 'interpolation-2026')
  assert.equal(result.confidence, '中')
  assert.equal(result.estimated, true)
})

test('2026 分数缺口使用三年历史曲线经两侧锚点校准', () => {
  const result = resolveUserRank(
    data([], {
      ranksPhysics: [rankRow(280, 1200), rankRow(320, 800)],
      historicalRanks: calibratedHistory(),
    }),
    preferences({ rank: '', score: '300' }),
  )

  assert.equal(result.rank, 1013)
  assert.equal(result.rangeMin, 1005)
  assert.equal(result.rangeMax, 1027)
  assert.equal(result.source, '近三年曲线经 2026 锚点校准估算')
  assert.equal(result.method, 'historical-calibrated')
  assert.equal(result.confidence, '中')
  assert.equal(result.estimated, true)
})

test('历史曲线查询尊重 score 到 score_max 的聚合区间', () => {
  const aggregateHistory = calibratedHistory({
    2023: {
      physics: [
        rankRow(280, 1000),
        rankRow(295, 800, { score_max: '305' }),
        rankRow(320, 600),
      ],
    },
  })
  const result = resolveUserRank(
    data([], {
      ranksPhysics: [rankRow(280, 1200), rankRow(320, 800)],
      historicalRanks: aggregateHistory,
    }),
    preferences({ rank: '', score: '300' }),
  )
  assert.equal(result.method, 'historical-calibrated')
})

test('历史年份不足、锚点过远、超出支持分数和离散度过大时拒绝估算', () => {
  const oneYear = { 2025: calibratedHistory()[2025] }
  assert.throws(
    () => resolveUserRank(
      data([], {
        ranksPhysics: [rankRow(280, 1200), rankRow(320, 800)],
        historicalRanks: oneYear,
      }),
      preferences({ rank: '', score: '300' }),
    ),
    /请直接输入全省位次/,
  )

  assert.throws(
    () => resolveUserRank(
      data([], {
        ranksPhysics: [rankRow(240, 1500), rankRow(360, 700)],
        historicalRanks: calibratedHistory(),
      }),
      preferences({ rank: '', score: '300' }),
    ),
    /请直接输入全省位次/,
  )

  assert.throws(
    () => resolveUserRank(
      data([], {
        ranksPhysics: [rankRow(530, 1200), rankRow(570, 800)],
        historicalRanks: calibratedHistory(),
      }),
      preferences({ rank: '', score: '550' }),
    ),
    /请直接输入全省位次/,
  )

  const divergentHistory = calibratedHistory({
    2024: {
      physics: [rankRow(280, 1000), rankRow(300, 2000), rankRow(320, 1000)],
    },
    2025: {
      physics: [rankRow(280, 1000), rankRow(300, 2200), rankRow(320, 1000)],
    },
  })
  assert.throws(
    () => resolveUserRank(
      data([], {
        ranksPhysics: [rankRow(280, 1200), rankRow(320, 800)],
        historicalRanks: divergentHistory,
      }),
      preferences({ rank: '', score: '300' }),
    ),
    /请直接输入全省位次/,
  )
})

test('估算区间跨越冲稳保边界时增加分层可能跨界风险', () => {
  const result = generateRecommendations(
    data([plan({ estimated_rank_2026: '1057' })], {
      ranksPhysics: [rankRow(280, 1200), rankRow(320, 800)],
      historicalRanks: calibratedHistory(),
    }),
    preferences({ rank: '', score: '300' }),
  )

  assert.equal(result.items[0].category, '稳一稳')
  assert.ok(result.items[0].risks.includes('分层可能跨界'))
  assert.deepEqual(result.rankRange, { min: 1005, max: 1027 })
})

test('推荐结果默认按录取门槛从高到低并使用稳定的置信度和代码次序', () => {
  const plans = [
    plan({ school_code: 'C003', group_code: 'G003', estimated_rank_2026: '1000' }),
    plan({ school_code: 'C002', group_code: 'G002', estimated_rank_2026: '950' }),
    plan({ school_code: 'C001', group_code: 'G001', estimated_rank_2026: '950' }),
    plan({ school_code: 'C000', group_code: 'G000', estimated_rank_2026: '900', is_new: '是' }),
  ]
  const scores2025 = ['G000', 'G001', 'G002', 'G003'].map((group_code) => ({
    subject: '物理',
    group_code,
    min_score: '300',
    min_rank: '1000',
  }))
  const result = generateRecommendations(
    data(plans, { scores2025 }),
    preferences(),
  )

  assert.deepEqual(
    result.items.map((item) => [item.referenceRank, item.schoolCode]),
    [[900, 'C000'], [950, 'C001'], [950, 'C002'], [1000, 'C003']],
  )
})
