import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import * as XLSX from 'xlsx'

const DATA_DIR = new URL('../public/data/', import.meta.url)

function loadCsv(fileName) {
  const source = fs.readFileSync(new URL(fileName, DATA_DIR), 'utf8').replace(/^\uFEFF/, '')
  const workbook = XLSX.read(source, { type: 'string', raw: true })
  return XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { defval: '' })
}

function numberValue(value) {
  const source = String(value ?? '').trim().replace(/,/g, '')
  if (!source) return undefined
  const parsed = Number(source)
  return Number.isFinite(parsed) ? parsed : undefined
}

function groupKey(row) {
  return `${row.subject}:${row.group_code}`
}

test('workbook-derived production dataset has the audited scope', () => {
  const plans = loadCsv('plans_2026.csv')
  const schools = loadCsv('schools.csv')
  const groups = new Map()
  const professionalKeys = new Set()

  for (const row of plans) {
    const key = groupKey(row)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)

    const professionalKey = `${key}:${row.major_code}`
    assert.equal(professionalKeys.has(professionalKey), false, `duplicate professional key: ${professionalKey}`)
    professionalKeys.add(professionalKey)
    assert.ok(numberValue(row.estimated_rank_2026) > 0, `${professionalKey} lacks a valid estimate`)
  }

  assert.equal(plans.length, 4_949)
  assert.equal(groups.size, 551)
  assert.equal(schools.length, 91)
  assert.equal(new Set(plans.map((row) => row.school_code)).size, 91)
  assert.equal(new Set(plans.filter((row) => row.joint_program === '是').map(groupKey)).size, 122)
  assert.equal([...groups.values()].filter((rows) => new Set(rows.map((row) => row.estimated_rank_2026)).size > 1).length, 331)

  for (const [key, rows] of groups) {
    const planTotal = rows.reduce((sum, row) => sum + (numberValue(row.plan_count) || 0), 0)
    assert.equal(numberValue(rows[0].group_plan_count), planTotal, `${key} group plan mismatch`)
  }

  const mixedGroup = plans.filter((row) => row.subject === '历史' && row.group_code === 'C15117')
  const computerMajor = mixedGroup.find((row) => row.major_name === '计算机应用技术')
  const childcareMajor = mixedGroup.find((row) => row.major_name === '婴幼儿托育服务与管理')
  assert.match(computerMajor?.direction || '', /计算机/)
  assert.doesNotMatch(childcareMajor?.direction || '', /计算机/)
  assert.ok(new Set(mixedGroup.map((row) => row.direction)).size > 1, 'mixed groups must keep professional-level directions')
})

test('historical group views use complete paired score and rank records', () => {
  const plans = loadCsv('plans_2026.csv')
  const planGroups = new Map()
  for (const row of plans) {
    const key = groupKey(row)
    if (!planGroups.has(key)) planGroups.set(key, [])
    planGroups.get(key).push(row)
  }

  const expectedCounts = { 2025: 528, 2024: 507, 2023: 407 }
  for (const year of [2025, 2024, 2023]) {
    const scores = loadCsv(`scores_${year}.csv`)
    assert.equal(scores.length, expectedCounts[year])
    assert.equal(new Set(scores.map(groupKey)).size, scores.length)

    for (const score of scores) {
      assert.ok(numberValue(score.min_score) > 0)
      assert.ok(numberValue(score.min_rank) > 0)
      const rows = planGroups.get(groupKey(score)) || []
      assert.ok(rows.length > 0, `${year} history points to an unknown group`)

      if (year === 2025) {
        assert.equal(numberValue(score.min_score), numberValue(rows[0].group_min_score_2025))
        assert.equal(numberValue(score.min_rank), numberValue(rows[0].group_min_rank_2025))
      } else {
        const rankedRows = rows.filter((row) => numberValue(row[`min_rank_${year}`]) > 0)
        const expectedRank = Math.max(...rankedRows.map((row) => numberValue(row[`min_rank_${year}`])))
        assert.equal(numberValue(score.min_rank), expectedRank)
        assert.ok(rankedRows.some((row) => (
          numberValue(row[`min_rank_${year}`]) === expectedRank
          && numberValue(row[`min_score_${year}`]) === numberValue(score.min_score)
        )), `${year} score/rank pair was split across professional records`)
      }
    }
  }
})
