import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildMajorKey,
  classifyByRank,
  generateRecommendations,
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

test('未填写位次时仅按精确分数换算', () => {
  const result = generateRecommendations(
    data([plan({ estimated_rank_2026: '1100' })]),
    preferences({ rank: '', score: '300' }),
  )

  assert.equal(result.userRank, 1000)
  assert.equal(result.rankSource, '按 2026 一分一段表换算')
  assert.throws(
    () => generateRecommendations(data([plan()]), preferences({ rank: '', score: '301' })),
    /缺少可靠的一分一段记录/,
  )
})
