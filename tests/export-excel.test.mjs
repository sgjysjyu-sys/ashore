import assert from 'node:assert/strict'
import test from 'node:test'
import * as XLSX from 'xlsx'
import { createVolunteerWorkbook } from '../src/utils/exportExcel.js'

const history = {
  2025: { admittedCount: 12, minScore: 390, minRank: 180000, averageScore: 405, averageRank: 170000, maxScore: 430, maxRank: 150000 },
  2024: { admittedCount: 10, minScore: 380, minRank: 185000, averageScore: 398, averageRank: 174000, maxScore: 420, maxRank: 155000 },
  2023: { admittedCount: 9, minScore: 370, minRank: 190000, averageScore: 390, averageRank: 178000, maxScore: 410, maxRank: 160000 },
}

test('Excel 草表包含双表、完整历史字段并保留专业代码前导零', () => {
  const workbook = createVolunteerWorkbook([{
    subject: '物理',
    schoolName: '示例院校',
    schoolCode: 'C001',
    groupCode: 'C00101',
    schoolType: '公办',
    city: '武汉',
    category: '稳一稳',
    referenceRank: 180000,
    estimatedRankMin: 170000,
    estimatedRankMax: 185000,
    groupAdmittedCount2025: 20,
    confidence: '高',
    planCount: 30,
    tuition: 5000,
    dataBasis: '2026 专业级预估位次',
    risks: [],
    representativeMajor: { majorCode: '01', majorName: '计算机应用技术', estimatedRank: 185000, planCount: 15, history },
    intendedMajor: { majorCode: '01', majorName: '计算机应用技术', estimatedRank: 185000, planCount: 15, history },
    matchedMajors: [{ majorCode: '01', majorName: '计算机应用技术', estimatedRank: 185000, planCount: 15, history }],
  }])

  assert.deepEqual(workbook.SheetNames, ['志愿草表', '专业明细'])
  const detailSheet = workbook.Sheets['专业明细']
  const rows = XLSX.utils.sheet_to_json(detailSheet, { raw: true })
  assert.equal(rows[0].专业代码, '01')
  assert.equal(rows[0]['2024最高位次'], 155000)
  assert.equal(rows[0]['2023录取人数'], 9)

  const headerCells = Object.entries(detailSheet).filter(([address]) => !address.startsWith('!'))
  const codeHeader = headerCells.find(([, cell]) => cell.v === '专业代码')
  assert.ok(codeHeader)
  const codeColumn = XLSX.utils.decode_cell(codeHeader[0]).c
  const codeCell = detailSheet[XLSX.utils.encode_cell({ r: 1, c: codeColumn })]
  assert.equal(codeCell.t, 's')
  assert.equal(codeCell.v, '01')
  assert.equal(codeCell.z, '@')
})
