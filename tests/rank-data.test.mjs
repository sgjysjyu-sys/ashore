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

function numeric(value) {
  const parsed = Number(String(value ?? '').replace(/,/g, '').trim())
  return Number.isFinite(parsed) ? parsed : undefined
}

const historicalSpecs = [
  { year: 2023, subject: '物理', suffix: 'physics', rows: 548, min: 150, max: 750 },
  { year: 2023, subject: '历史', suffix: 'history', rows: 520, min: 150, max: 750 },
  { year: 2024, subject: '物理', suffix: 'physics', rows: 546, min: 150, max: 750 },
  { year: 2024, subject: '历史', suffix: 'history', rows: 521, min: 150, max: 750 },
  { year: 2025, subject: '物理', suffix: 'physics', rows: 693, min: 0, max: 750 },
  { year: 2025, subject: '历史', suffix: 'history', rows: 675, min: 0, max: 750 },
]

test('2023—2025 一分一段表完整保留发布区间与人数关系', () => {
  let totalRows = 0
  let zeroCountRows = 0
  let aggregateRows = 0

  for (const spec of historicalSpecs) {
    const fileName = `ranks_${spec.year}_${spec.suffix}.csv`
    const rows = loadCsv(fileName)
    totalRows += rows.length
    assert.equal(rows.length, spec.rows, `${fileName} row count`)

    const expectedFields = [
      'year', 'subject', 'score', 'score_max', 'rank_from', 'rank_to', 'count',
      'batch', 'control_score', 'quality', 'remarks', 'source_method', 'data_basis',
    ]
    expectedFields.forEach((field) => assert.ok(field in rows[0], `${fileName} lacks ${field}`))

    const coveredScores = new Set()
    const sorted = [...rows].sort((a, b) => numeric(b.score) - numeric(a.score))
    let previousRankTo = 0
    for (const row of sorted) {
      assert.equal(numeric(row.year), spec.year)
      assert.equal(row.subject, spec.subject)
      const score = numeric(row.score)
      const scoreMax = numeric(row.score_max)
      const rankFrom = numeric(row.rank_from)
      const rankTo = numeric(row.rank_to)
      const count = numeric(row.count)
      assert.ok(score >= spec.min && scoreMax <= spec.max && score <= scoreMax)
      assert.ok(rankFrom > 0 && rankTo >= rankFrom && count >= 0)
      assert.ok(rankTo >= previousRankTo, `${fileName} cumulative rank reversed at ${score}`)
      previousRankTo = rankTo

      if (count === 0) {
        zeroCountRows += 1
        assert.equal(rankFrom, rankTo, `${fileName} zero-count rank interval`)
      } else {
        assert.equal(rankTo - rankFrom + 1, count, `${fileName} count/rank interval mismatch at ${score}`)
      }
      if (scoreMax > score) aggregateRows += 1
      for (let current = score; current <= scoreMax; current += 1) {
        assert.equal(coveredScores.has(current), false, `${fileName} overlapping score ${current}`)
        coveredScores.add(current)
      }
    }

    assert.equal(Math.min(...coveredScores), spec.min)
    assert.equal(Math.max(...coveredScores), spec.max)
    assert.equal(coveredScores.size, spec.max - spec.min + 1, `${fileName} has score gaps`)
  }

  assert.equal(totalRows, 3_503)
  assert.equal(zeroCountRows, 57)
  assert.equal(aggregateRows, 6)
})

test('2026 一分一段表保持原始行数并明确存在缺分和异常', () => {
  for (const [suffix, expectedRows] of [['physics', 185], ['history', 176]]) {
    const rows = loadCsv(`ranks_2026_${suffix}.csv`)
    assert.equal(rows.length, expectedRows)
    assert.ok(rows.some((row) => String(row.remarks).includes('异常')))

    const scores = rows.map((row) => numeric(row.score)).filter(Number.isFinite)
    const fullRangeSize = Math.max(...scores) - Math.min(...scores) + 1
    assert.ok(new Set(scores).size < fullRangeSize, `2026 ${suffix} must not be treated as complete`)
  }
})

test('位次导入报告可公开复核且不泄露本机路径', () => {
  const source = fs.readFileSync(new URL('rank_import_report.json', DATA_DIR), 'utf8')
  assert.doesNotMatch(source, /[A-Za-z]:\\/)
  assert.match(source, /sha-?256/i)
  for (const fileName of [
    '湖北2023年的一分一段表.xlsx',
    '湖北2024年的一分一段表.xlsx',
    '湖北2025年的一分一段表.xlsx',
    '2026_物理_一分一段表.csv',
    '2026_历史_一分一段表.csv',
  ]) assert.match(source, new RegExp(fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))

  const report = JSON.parse(source)
  assert.equal(report.validation.passed, true)
  assert.equal(report.validation.actual_total_rows, 3_503)
  assert.equal(report.validation.actual_zero_count_rows, 57)
  assert.equal(report.topAggregateRanges.length, 6)

  const physics2026 = report.existing2026Audit.physics
  assert.equal(physics2026.complete, false)
  assert.equal(physics2026.row_count, 185)
  assert.equal(physics2026.missing_score_count_within_observed_range, 336)
  assert.equal(physics2026.cumulative_reversal_count, 2)
  assert.equal(physics2026.anomalous_remark_row_count, 3)

  const history2026 = report.existing2026Audit.history
  assert.equal(history2026.complete, false)
  assert.equal(history2026.row_count, 176)
  assert.equal(history2026.missing_score_count_within_observed_range, 333)
  assert.equal(history2026.cumulative_reversal_count, 4)
  assert.equal(history2026.anomalous_remark_row_count, 7)
})
