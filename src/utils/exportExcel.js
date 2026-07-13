import * as XLSX from 'xlsx'

const DISCLAIMER = '仅供参考，最终以湖北省招生数智综合平台、《湖北招生考试》杂志、省招办及高校招生章程为准'
const text = (value) => String(value ?? '').trim()
const displayNumber = (value) => {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : ''
}

function historyValue(history, year, field) {
  const row = history?.[year] || history?.[String(year)] || {}
  const aliases = {
    admissionCount: ['admittedCount', 'admissionCount', 'admitted_count', 'admission_count'],
    minScore: ['minScore', 'min_score'],
    minRank: ['minRank', 'min_rank'],
    avgScore: ['averageScore', 'avgScore', 'average_score', 'avg_score'],
    avgRank: ['averageRank', 'avgRank', 'average_rank', 'avg_rank'],
    maxScore: ['maxScore', 'max_score'],
    maxRank: ['maxRank', 'max_rank'],
  }
  const key = aliases[field]?.find((name) => row[name] !== undefined && row[name] !== '')
  return key ? row[key] : ''
}

function forceTextColumns(worksheet, headers) {
  const range = XLSX.utils.decode_range(worksheet['!ref'] || 'A1:A1')
  headers.forEach((header) => {
    const column = Object.keys(worksheet).find((address) => address[0] !== '!' && worksheet[address]?.v === header)
    if (!column) return
    const columnIndex = XLSX.utils.decode_cell(column).c
    for (let row = range.s.r + 1; row <= range.e.r; row += 1) {
      const address = XLSX.utils.encode_cell({ r: row, c: columnIndex })
      if (!worksheet[address]) continue
      worksheet[address].t = 's'
      worksheet[address].v = text(worksheet[address].v)
      worksheet[address].z = '@'
    }
  })
}

function volunteerRows(items) {
  return items.map((item, index) => ({
    志愿顺序: index + 1,
    首选科目: item.subject,
    院校名称: item.schoolName,
    院校代码: text(item.schoolCode),
    专业组代码: text(item.groupCode),
    代表专业: item.intendedMajor?.majorName || item.representativeMajor?.majorName || item.majors || '',
    代表专业代码: text(item.intendedMajor?.majorCode || item.representativeMajor?.majorCode),
    城市: item.city,
    院校性质: item.schoolType,
    推荐类型: item.category,
    '2026参考位次': displayNumber(item.referenceRank),
    '2026预估位次范围': item.estimatedRankMin && item.estimatedRankMax
      ? `${Number(item.estimatedRankMin).toLocaleString()}–${Number(item.estimatedRankMax).toLocaleString()}` : '',
    数据置信度: item.confidence || '',
    '2025专业组录取人数': displayNumber(item.groupAdmittedCount2025),
    '2026招生人数': displayNumber(item.planCount),
    '学费（元/年）': displayNumber(item.tuition),
    风险提示: item.risks?.join('、') || '无',
    数据依据: item.dataBasis || '',
    状态: item.needsReview ? '需复核' : '有效',
    免责声明: DISCLAIMER,
  }))
}

function majorRows(items) {
  const rows = []
  items.forEach((item, index) => {
    const majors = item.matchedMajors?.length
      ? item.matchedMajors
      : [item.intendedMajor || item.representativeMajor].filter(Boolean)
    majors.forEach((major) => {
      rows.push({
        志愿顺序: index + 1,
        首选科目: item.subject,
        院校名称: item.schoolName,
        院校代码: text(item.schoolCode),
        专业组代码: text(item.groupCode),
        专业代码: text(major.majorCode),
        专业名称: major.majorFullName || major.majorName || '',
        是否意向专业: major.majorCode && major.majorCode === item.intendedMajor?.majorCode ? '是' : '',
        '2026预估位次': displayNumber(major.estimatedRank),
        '2026计划人数': displayNumber(major.planCount),
        '2025录取人数': displayNumber(historyValue(major.history, 2025, 'admissionCount')),
        '2025最低分': displayNumber(historyValue(major.history, 2025, 'minScore')),
        '2025最低位次': displayNumber(historyValue(major.history, 2025, 'minRank')),
        '2025平均分': displayNumber(historyValue(major.history, 2025, 'avgScore')),
        '2025平均位次': displayNumber(historyValue(major.history, 2025, 'avgRank')),
        '2025最高分': displayNumber(historyValue(major.history, 2025, 'maxScore')),
        '2025最高位次': displayNumber(historyValue(major.history, 2025, 'maxRank')),
        '2024录取人数': displayNumber(historyValue(major.history, 2024, 'admissionCount')),
        '2024最低分': displayNumber(historyValue(major.history, 2024, 'minScore')),
        '2024最低位次': displayNumber(historyValue(major.history, 2024, 'minRank')),
        '2024平均分': displayNumber(historyValue(major.history, 2024, 'avgScore')),
        '2024平均位次': displayNumber(historyValue(major.history, 2024, 'avgRank')),
        '2024最高分': displayNumber(historyValue(major.history, 2024, 'maxScore')),
        '2024最高位次': displayNumber(historyValue(major.history, 2024, 'maxRank')),
        '2023录取人数': displayNumber(historyValue(major.history, 2023, 'admissionCount')),
        '2023最低分': displayNumber(historyValue(major.history, 2023, 'minScore')),
        '2023最低位次': displayNumber(historyValue(major.history, 2023, 'minRank')),
        '2023平均分': displayNumber(historyValue(major.history, 2023, 'avgScore')),
        '2023平均位次': displayNumber(historyValue(major.history, 2023, 'avgRank')),
        '2023最高分': displayNumber(historyValue(major.history, 2023, 'maxScore')),
        '2023最高位次': displayNumber(historyValue(major.history, 2023, 'maxRank')),
        数据依据: item.dataBasis || '',
      })
    })
  })
  return rows
}

export function createVolunteerWorkbook(items) {
  const safeItems = Array.isArray(items) ? items : []
  const workbook = XLSX.utils.book_new()
  const volunteers = XLSX.utils.json_to_sheet(volunteerRows(safeItems))
  volunteers['!cols'] = [8, 10, 24, 12, 14, 24, 14, 10, 10, 10, 14, 20, 12, 16, 14, 16, 28, 34, 10, 48].map((wch) => ({ wch }))
  forceTextColumns(volunteers, ['院校代码', '专业组代码', '代表专业代码'])
  XLSX.utils.book_append_sheet(workbook, volunteers, '志愿草表')

  const detailRows = majorRows(safeItems)
  const details = XLSX.utils.json_to_sheet(detailRows)
  details['!cols'] = Object.keys(detailRows[0] || {}).map((header) => ({
    wch: header === '专业名称' ? 28 : header === '数据依据' ? 34 : header.includes('位次') ? 14 : 12,
  }))
  forceTextColumns(details, ['院校代码', '专业组代码', '专业代码'])
  XLSX.utils.book_append_sheet(workbook, details, '专业明细')
  return workbook
}

export function exportVolunteerList(items, fileName = '湖北高考志愿草表.xlsx') {
  XLSX.writeFile(createVolunteerWorkbook(items), fileName)
}
