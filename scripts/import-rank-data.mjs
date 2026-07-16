import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import * as XLSX from 'xlsx'

XLSX.set_fs(fs)

const SOURCE_DIR = process.argv[2] ? path.resolve(process.argv[2]) : ''
const OUTPUT_DIR = path.resolve(process.cwd(), 'public', 'data')
const YEARS = [2023, 2024, 2025]
const SUBJECTS = ['physics', 'history']
const SUBJECT_LABELS = { physics: '物理', history: '历史' }
const EXPECTED_COUNTS = {
  2023: { physics: 548, history: 520 },
  2024: { physics: 546, history: 521 },
  2025: { physics: 693, history: 675 },
}
const EXPECTED_MIN_SCORES = { 2023: 150, 2024: 150, 2025: 0 }
const EXPECTED_TOTAL_ROWS = 3503
const EXPECTED_ZERO_COUNT_ROWS = 57
const EXPECTED_TOP_AGGREGATES = {
  2023: { physics: [697, 750], history: [669, 750] },
  2024: { physics: [695, 750], history: [670, 750] },
  2025: { physics: [692, 750], history: [674, 750] },
}

const SOURCE_HEADERS = {
  year: '年份',
  subject: '科类',
  batch: '批次',
  controlScore: '控制线(分)',
  score: '分数(分)',
  count: '本段人数(人)',
  cumulative: '累计人数(人)',
  rankRange: '排名区间',
}

const OUTPUT_HEADERS = [
  'year',
  'subject',
  'score',
  'score_max',
  'rank_from',
  'rank_to',
  'count',
  'batch',
  'control_score',
  'quality',
  'remarks',
  'source_method',
  'data_basis',
]

function fail(message) {
  throw new Error(message)
}

function requireSourceDirectory() {
  if (!SOURCE_DIR) {
    fail('用法：node scripts/import-rank-data.mjs <包含一分一段表的目录>')
  }
  if (!fs.existsSync(SOURCE_DIR) || !fs.statSync(SOURCE_DIR).isDirectory()) {
    fail(`数据目录不存在或不是目录：${SOURCE_DIR}`)
  }
}

function sha256(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex')
}

function toInteger(value, label) {
  const number = Number(String(value ?? '').trim())
  if (!Number.isInteger(number)) fail(`${label} 不是整数：${value}`)
  return number
}

function normalizeSubject(value) {
  const text = String(value ?? '').trim()
  if (text === '物理' || text === '物理类') return 'physics'
  if (text === '历史' || text === '历史类') return 'history'
  fail(`无法识别科类：${value}`)
}

function parseInterval(value, label) {
  const match = String(value ?? '').trim().match(/^(\d+)\s*(?:-|–|—|~|至)\s*(\d+)$/)
  if (!match) fail(`${label} 不是有效区间：${value}`)
  const from = Number(match[1])
  const to = Number(match[2])
  if (!Number.isInteger(from) || !Number.isInteger(to) || from > to) {
    fail(`${label} 区间无效：${value}`)
  }
  return [from, to]
}

function parseScore(value, label) {
  const text = String(value ?? '').trim()
  const intervalMatch = text.match(/^(\d+)\s*(?:-|–|—|~|至)\s*(\d+)$/)
  if (intervalMatch) {
    const score = Number(intervalMatch[1])
    const scoreMax = Number(intervalMatch[2])
    if (score > scoreMax || score < 0 || scoreMax > 750) fail(`${label} 分数区间无效：${value}`)
    return [score, scoreMax]
  }
  const score = toInteger(text, label)
  if (score < 0 || score > 750) fail(`${label} 分数超出 0–750：${value}`)
  return [score, score]
}

function findHistoricalWorkbook(year) {
  const matches = fs.readdirSync(SOURCE_DIR)
    .filter((fileName) => fileName.toLowerCase().endsWith('.xlsx') && fileName.includes(String(year)))
  if (matches.length !== 1) {
    fail(`${year} 年工作簿应当且只能找到一份，实际找到 ${matches.length} 份`)
  }
  return path.join(SOURCE_DIR, matches[0])
}

function readSheetRows(filePath) {
  const workbook = XLSX.readFile(filePath, { raw: true })
  if (workbook.SheetNames.length !== 1) {
    fail(`${path.basename(filePath)} 应仅包含一个工作表`)
  }
  const worksheet = workbook.Sheets[workbook.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json(worksheet, { defval: '', raw: true })
  if (!rows.length) fail(`${path.basename(filePath)} 没有数据行`)
  const headers = new Set(Object.keys(rows[0]))
  for (const header of Object.values(SOURCE_HEADERS)) {
    if (!headers.has(header)) fail(`${path.basename(filePath)} 缺少字段：${header}`)
  }
  return rows
}

function normalizeHistoricalRow(rawRow, expectedYear, rowNumber, sourceFileName) {
  const label = `${sourceFileName} 第 ${rowNumber} 行`
  const year = toInteger(rawRow[SOURCE_HEADERS.year], `${label} 年份`)
  if (year !== expectedYear) fail(`${label} 年份应为 ${expectedYear}，实际为 ${year}`)

  const subjectKey = normalizeSubject(rawRow[SOURCE_HEADERS.subject])
  const [score, scoreMax] = parseScore(rawRow[SOURCE_HEADERS.score], `${label} 分数`)
  const count = toInteger(rawRow[SOURCE_HEADERS.count], `${label} 本段人数`)
  const cumulative = toInteger(rawRow[SOURCE_HEADERS.cumulative], `${label} 累计人数`)
  const controlScore = toInteger(rawRow[SOURCE_HEADERS.controlScore], `${label} 控制线`)
  if (count < 0 || cumulative < 0 || controlScore < 0 || controlScore > 750) {
    fail(`${label} 出现负人数、负位次或异常控制线`)
  }

  const [rawRankFrom, rawRankTo] = parseInterval(rawRow[SOURCE_HEADERS.rankRange], `${label} 排名区间`)
  let rankFrom = rawRankFrom
  let rankTo = rawRankTo
  if (count === 0) {
    if (rawRankFrom !== cumulative || rawRankTo !== cumulative) {
      fail(`${label} 零人数记录的排名区间应等于累计人数 ${cumulative}`)
    }
    rankFrom = cumulative
    rankTo = cumulative
  } else {
    if (rankTo !== cumulative) fail(`${label} 排名区间终点与累计人数不一致`)
    if (rankTo - rankFrom + 1 !== count) fail(`${label} 排名区间人数与本段人数不一致`)
  }

  const remarks = []
  if (scoreMax > score) remarks.push('最高分聚合区间，按原始区间保留')
  if (count === 0) remarks.push('本分数段人数为 0，位次边界按累计人数保留')
  if (!remarks.length) remarks.push('用户提供的一分一段数据')

  return {
    subjectKey,
    cumulative,
    output: {
      year,
      subject: SUBJECT_LABELS[subjectKey],
      score,
      score_max: scoreMax,
      rank_from: rankFrom,
      rank_to: rankTo,
      count,
      batch: String(rawRow[SOURCE_HEADERS.batch] ?? '').trim(),
      control_score: controlScore,
      quality: 'reliable',
      remarks: remarks.join('；'),
      source_method: 'user_provided_annual_rank_table',
      data_basis: `用户提供的 ${year} 年湖北一分一段表，按原始分数段、段内人数和累计人数转换`,
    },
  }
}

function validateHistoricalGroup(year, subjectKey, records) {
  const expectedCount = EXPECTED_COUNTS[year][subjectKey]
  if (records.length !== expectedCount) {
    fail(`${year} ${SUBJECT_LABELS[subjectKey]}行数应为 ${expectedCount}，实际为 ${records.length}`)
  }

  const sorted = [...records].sort((a, b) => b.output.score_max - a.output.score_max || b.output.score - a.output.score)
  const seen = new Set()
  let previous = null
  for (const record of sorted) {
    const row = record.output
    const key = `${row.score}-${row.score_max}`
    if (seen.has(key)) fail(`${year} ${row.subject}出现重复分数段：${key}`)
    seen.add(key)

    if (!previous) {
      if (row.score_max !== 750) fail(`${year} ${row.subject}最高分覆盖应到 750 分`)
      if (row.rank_to !== row.count) fail(`${year} ${row.subject}首段累计人数与本段人数不一致`)
      if (row.count > 0 && row.rank_from !== 1) fail(`${year} ${row.subject}首段排名应从 1 开始`)
    } else {
      if (row.score_max !== previous.output.score - 1) {
        fail(`${year} ${row.subject}分数覆盖不连续：${previous.output.score} 与 ${row.score_max}`)
      }
      if (row.rank_to < previous.output.rank_to) {
        fail(`${year} ${row.subject}累计人数发生倒退：${row.score}`)
      }
      if (row.rank_to - previous.output.rank_to !== row.count) {
        fail(`${year} ${row.subject}累计人数增量与本段人数不一致：${row.score}`)
      }
      const expectedRankFrom = row.count === 0 ? row.rank_to : previous.output.rank_to + 1
      if (row.rank_from !== expectedRankFrom) {
        fail(`${year} ${row.subject}排名区间起点不连续：${row.score}`)
      }
    }
    previous = record
  }

  const minScore = sorted.at(-1).output.score
  if (minScore !== EXPECTED_MIN_SCORES[year]) {
    fail(`${year} ${SUBJECT_LABELS[subjectKey]}最低发布分数应为 ${EXPECTED_MIN_SCORES[year]}，实际为 ${minScore}`)
  }

  const aggregates = sorted.filter((record) => record.output.score_max > record.output.score)
  if (aggregates.length !== 1) fail(`${year} ${SUBJECT_LABELS[subjectKey]}应恰好保留一个最高分聚合区间`)
  const [expectedFrom, expectedTo] = EXPECTED_TOP_AGGREGATES[year][subjectKey]
  if (aggregates[0].output.score !== expectedFrom || aggregates[0].output.score_max !== expectedTo) {
    fail(`${year} ${SUBJECT_LABELS[subjectKey]}最高分聚合区间与预期不一致`)
  }

  return sorted
}

function rowsToCsv(rows) {
  const worksheet = XLSX.utils.json_to_sheet(rows, { header: OUTPUT_HEADERS })
  return XLSX.utils.sheet_to_csv(worksheet, { FS: ',', RS: '\n', blankrows: false })
}

function readCsvRows(filePath) {
  const workbook = XLSX.read(fs.readFileSync(filePath), { type: 'buffer', raw: true })
  return XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { defval: '', raw: true })
}

function validateGeneratedCsv(filePath, expectedRows) {
  const workbook = XLSX.read(fs.readFileSync(filePath), { type: 'buffer', raw: true })
  const worksheet = workbook.Sheets[workbook.SheetNames[0]]
  const matrix = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '', raw: true })
  const headers = (matrix[0] ?? []).map(String)
  if (headers.join('\u0000') !== OUTPUT_HEADERS.join('\u0000')) {
    fail(`${path.basename(filePath)} 回读表头不一致`)
  }
  if (matrix.length - 1 !== expectedRows) {
    fail(`${path.basename(filePath)} 回读行数应为 ${expectedRows}，实际为 ${matrix.length - 1}`)
  }
}

function compressRanges(numbers) {
  if (!numbers.length) return []
  const sorted = [...new Set(numbers)].sort((a, b) => a - b)
  const ranges = []
  let start = sorted[0]
  let end = sorted[0]
  for (const number of sorted.slice(1)) {
    if (number === end + 1) {
      end = number
    } else {
      ranges.push({ score_min: start, score_max: end, count: end - start + 1 })
      start = number
      end = number
    }
  }
  ranges.push({ score_min: start, score_max: end, count: end - start + 1 })
  return ranges
}

function compressReliableRuns(rows) {
  const scores = rows
    .filter((row) => !String(row.remarks ?? '').includes('异常'))
    .map((row) => Number(row.score))
    .filter(Number.isInteger)
  return compressRanges(scores)
}

function audit2026File(filePath, expectedSubjectKey) {
  if (!fs.existsSync(filePath)) fail(`缺少现有 2026 位次表：${path.basename(filePath)}`)
  const rows = readCsvRows(filePath).map((rawRow, index) => {
    const subjectKey = normalizeSubject(rawRow.subject)
    if (subjectKey !== expectedSubjectKey) fail(`${path.basename(filePath)} 第 ${index + 2} 行科类不一致`)
    return {
      year: toInteger(rawRow.year, `${path.basename(filePath)} 年份`),
      subjectKey,
      score: toInteger(rawRow.score, `${path.basename(filePath)} 分数`),
      rankFrom: toInteger(rawRow.rank_from, `${path.basename(filePath)} 位次起点`),
      rankTo: toInteger(rawRow.rank_to, `${path.basename(filePath)} 位次终点`),
      count: toInteger(rawRow.count, `${path.basename(filePath)} 人数`),
      remarks: String(rawRow.remarks ?? '').trim(),
    }
  }).sort((a, b) => b.score - a.score)

  const scores = new Set(rows.map((row) => row.score))
  if (scores.size !== rows.length) fail(`${path.basename(filePath)} 出现重复分数`)
  const maxScore = Math.max(...scores)
  const minScore = Math.min(...scores)
  const missingScores = []
  for (let score = minScore; score <= maxScore; score += 1) {
    if (!scores.has(score)) missingScores.push(score)
  }

  const cumulativeReversals = []
  const contiguousCountMismatches = []
  for (let index = 1; index < rows.length; index += 1) {
    const previous = rows[index - 1]
    const current = rows[index]
    if (current.rankTo < previous.rankTo) {
      cumulativeReversals.push({ higher_score: previous.score, lower_score: current.score })
    }
    if (current.score === previous.score - 1 && current.rankTo - previous.rankTo !== current.count) {
      contiguousCountMismatches.push({ higher_score: previous.score, lower_score: current.score })
    }
  }

  return {
    fileName: path.basename(filePath),
    sha256: sha256(filePath),
    rows,
    audit: {
      complete: false,
      row_count: rows.length,
      observed_score_min: minScore,
      observed_score_max: maxScore,
      missing_score_count_within_observed_range: missingScores.length,
      gap_ranges: compressRanges(missingScores),
      cumulative_reversal_count: cumulativeReversals.length,
      cumulative_reversals: cumulativeReversals,
      contiguous_count_mismatch_count: contiguousCountMismatches.length,
      contiguous_count_mismatches: contiguousCountMismatches,
      anomalous_remark_row_count: rows.filter((row) => row.remarks.includes('异常')).length,
      reliable_score_runs: compressReliableRuns(rows),
      limitation: '现有 2026 数据存在缺分和原始累计人数异常，只可将未标异常的精确分数作为换算锚点，不得视为完整一分一段表。',
    },
  }
}

function findProvided2026Csv(subjectKey) {
  const label = SUBJECT_LABELS[subjectKey]
  return fs.readdirSync(SOURCE_DIR)
    .filter((fileName) => fileName.toLowerCase().endsWith('.csv') && fileName.includes('2026') && fileName.includes(label))
    .map((fileName) => path.join(SOURCE_DIR, fileName))
}

function validateProvided2026Reference(filePath, existingRows, subjectKey) {
  const rows = readCsvRows(filePath).map((row) => ({
    year: toInteger(row['年份'] ?? row.year, `${path.basename(filePath)} 年份`),
    subjectKey: normalizeSubject(row['科类'] ?? row.subject),
    score: toInteger(row['分数'] ?? row.score, `${path.basename(filePath)} 分数`),
    count: toInteger(row['段内人数'] ?? row.count, `${path.basename(filePath)} 段内人数`),
    rankTo: toInteger(row['累计人数'] ?? row.rank_to, `${path.basename(filePath)} 累计人数`),
  })).sort((a, b) => b.score - a.score)

  if (rows.some((row) => row.year !== 2026 || row.subjectKey !== subjectKey)) {
    fail(`${path.basename(filePath)} 年份或科类与文件名不一致`)
  }
  if (rows.length !== existingRows.length) {
    fail(`${path.basename(filePath)} 与项目现有 2026 数据行数不一致`)
  }
  for (let index = 0; index < rows.length; index += 1) {
    const provided = rows[index]
    const existing = existingRows[index]
    if (
      provided.score !== existing.score
      || provided.count !== existing.count
      || provided.rankTo !== existing.rankTo
    ) {
      fail(`${path.basename(filePath)} 与项目现有 2026 数据在 ${provided.score} 分处不一致`)
    }
  }
}

function replaceAtomically(tempDir, fileNames) {
  const backupDir = fs.mkdtempSync(path.join(OUTPUT_DIR, '.rank-backup-'))
  const backedUp = []
  const installed = []
  try {
    for (const fileName of fileNames) {
      const targetPath = path.join(OUTPUT_DIR, fileName)
      if (fs.existsSync(targetPath)) {
        fs.renameSync(targetPath, path.join(backupDir, fileName))
        backedUp.push(fileName)
      }
    }
    for (const fileName of fileNames) {
      fs.renameSync(path.join(tempDir, fileName), path.join(OUTPUT_DIR, fileName))
      installed.push(fileName)
    }
  } catch (error) {
    for (const fileName of installed) {
      fs.rmSync(path.join(OUTPUT_DIR, fileName), { force: true })
    }
    for (const fileName of backedUp) {
      const backupPath = path.join(backupDir, fileName)
      if (fs.existsSync(backupPath)) fs.renameSync(backupPath, path.join(OUTPUT_DIR, fileName))
    }
    throw error
  } finally {
    fs.rmSync(backupDir, { recursive: true, force: true })
  }
}

function main() {
  requireSourceDirectory()
  fs.mkdirSync(OUTPUT_DIR, { recursive: true })
  const tempDir = fs.mkdtempSync(path.join(OUTPUT_DIR, '.rank-import-'))

  try {
    const sourceFiles = []
    const normalizedByYear = {}
    for (const year of YEARS) {
      const workbookPath = findHistoricalWorkbook(year)
      sourceFiles.push({
        fileName: path.basename(workbookPath),
        role: 'historical_rank_workbook',
        imported: true,
        sha256: sha256(workbookPath),
      })
      const sourceRows = readSheetRows(workbookPath)
      const normalized = sourceRows.map((row, index) => (
        normalizeHistoricalRow(row, year, index + 2, path.basename(workbookPath))
      ))
      normalizedByYear[year] = {}
      for (const subjectKey of SUBJECTS) {
        const group = normalized.filter((record) => record.subjectKey === subjectKey)
        normalizedByYear[year][subjectKey] = validateHistoricalGroup(year, subjectKey, group)
      }
    }

    const allHistoricalRows = YEARS.flatMap((year) => (
      SUBJECTS.flatMap((subjectKey) => normalizedByYear[year][subjectKey])
    ))
    if (allHistoricalRows.length !== EXPECTED_TOTAL_ROWS) {
      fail(`历史位次表总行数应为 ${EXPECTED_TOTAL_ROWS}，实际为 ${allHistoricalRows.length}`)
    }
    const zeroCountRows = allHistoricalRows.filter((record) => record.output.count === 0).length
    if (zeroCountRows !== EXPECTED_ZERO_COUNT_ROWS) {
      fail(`零人数记录应为 ${EXPECTED_ZERO_COUNT_ROWS}，实际为 ${zeroCountRows}`)
    }

    const outputFiles = []
    for (const year of YEARS) {
      for (const subjectKey of SUBJECTS) {
        const fileName = `ranks_${year}_${subjectKey}.csv`
        const filePath = path.join(tempDir, fileName)
        const rows = normalizedByYear[year][subjectKey].map((record) => record.output)
        fs.writeFileSync(filePath, rowsToCsv(rows), 'utf8')
        validateGeneratedCsv(filePath, EXPECTED_COUNTS[year][subjectKey])
        outputFiles.push({
          fileName,
          sha256: sha256(filePath),
          row_count: rows.length,
        })
      }
    }

    const existing2026 = {}
    for (const subjectKey of SUBJECTS) {
      const existingPath = path.join(OUTPUT_DIR, `ranks_2026_${subjectKey}.csv`)
      existing2026[subjectKey] = audit2026File(existingPath, subjectKey)
      const providedMatches = findProvided2026Csv(subjectKey)
      if (providedMatches.length > 1) fail(`提供目录中找到多份 2026 ${SUBJECT_LABELS[subjectKey]} CSV`)
      if (providedMatches.length === 1) {
        validateProvided2026Reference(providedMatches[0], existing2026[subjectKey].rows, subjectKey)
        sourceFiles.push({
          fileName: path.basename(providedMatches[0]),
          role: 'provided_2026_reference_not_imported',
          imported: false,
          matches_existing_project_data: true,
          sha256: sha256(providedMatches[0]),
        })
      }
    }

    const coverage = {}
    const topAggregateRanges = []
    for (const year of YEARS) {
      coverage[year] = {}
      for (const subjectKey of SUBJECTS) {
        const rows = normalizedByYear[year][subjectKey].map((record) => record.output)
        const topAggregate = rows.find((row) => row.score_max > row.score)
        coverage[year][subjectKey] = {
          row_count: rows.length,
          published_score_min: rows.at(-1).score,
          published_score_max: rows[0].score_max,
          continuous_published_coverage: true,
          zero_count_rows: rows.filter((row) => row.count === 0).length,
          ending_cumulative_count: rows.at(-1).rank_to,
        }
        topAggregateRanges.push({
          year,
          subject: SUBJECT_LABELS[subjectKey],
          score_min: topAggregate.score,
          score_max: topAggregate.score_max,
          count: topAggregate.count,
          rank_from: topAggregate.rank_from,
          rank_to: topAggregate.rank_to,
        })
      }
    }

    const report = {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      sourceFiles: sourceFiles.sort((a, b) => a.fileName.localeCompare(b.fileName, 'zh-CN')),
      outputs: outputFiles,
      validation: {
        passed: true,
        expected_total_rows: EXPECTED_TOTAL_ROWS,
        actual_total_rows: allHistoricalRows.length,
        expected_zero_count_rows: EXPECTED_ZERO_COUNT_ROWS,
        actual_zero_count_rows: zeroCountRows,
        fixed_row_counts: EXPECTED_COUNTS,
        continuous_published_score_coverage: true,
        cumulative_counts_monotonic: true,
        cumulative_increments_match_segment_counts: true,
        top_aggregate_ranges_preserved: true,
      },
      historicalCoverage: coverage,
      topAggregateRanges,
      existing2026Audit: {
        source_note: '审计对象为项目中原有的 2026 CSV；本次导入不改写这两份文件。',
        physics: {
          fileName: existing2026.physics.fileName,
          sha256: existing2026.physics.sha256,
          ...existing2026.physics.audit,
        },
        history: {
          fileName: existing2026.history.fileName,
          sha256: existing2026.history.sha256,
          ...existing2026.history.audit,
        },
      },
    }

    const reportFileName = 'rank_import_report.json'
    fs.writeFileSync(path.join(tempDir, reportFileName), `${JSON.stringify(report, null, 2)}\n`, 'utf8')
    JSON.parse(fs.readFileSync(path.join(tempDir, reportFileName), 'utf8'))

    const targetFiles = [...outputFiles.map((file) => file.fileName), reportFileName]
    replaceAtomically(tempDir, targetFiles)

    console.log(`位次数据导入完成：${allHistoricalRows.length} 行，零人数记录 ${zeroCountRows} 行。`)
    for (const file of outputFiles) console.log(`${file.fileName}: ${file.row_count} 行`)
    console.log(`2026 物理：${existing2026.physics.audit.row_count} 行，缺分 ${existing2026.physics.audit.missing_score_count_within_observed_range}，累计倒退 ${existing2026.physics.audit.cumulative_reversal_count}`)
    console.log(`2026 历史：${existing2026.history.audit.row_count} 行，缺分 ${existing2026.history.audit.missing_score_count_within_observed_range}，累计倒退 ${existing2026.history.audit.cumulative_reversal_count}`)
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
}

main()
