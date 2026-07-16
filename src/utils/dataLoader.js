import * as XLSX from 'xlsx'

const DATA_FILES = {
  plans: 'plans_2026.csv',
  scores2025: 'scores_2025.csv',
  scores2024: 'scores_2024.csv',
  scores2023: 'scores_2023.csv',
  ranksPhysics: 'ranks_2026_physics.csv',
  ranksHistory: 'ranks_2026_history.csv',
  schools: 'schools.csv',
}

const HISTORICAL_RANK_FILES = [
  { year: 2023, subject: 'physics', file: 'ranks_2023_physics.csv' },
  { year: 2023, subject: 'history', file: 'ranks_2023_history.csv' },
  { year: 2024, subject: 'physics', file: 'ranks_2024_physics.csv' },
  { year: 2024, subject: 'history', file: 'ranks_2024_history.csv' },
  { year: 2025, subject: 'physics', file: 'ranks_2025_physics.csv' },
  { year: 2025, subject: 'history', file: 'ranks_2025_history.csv' },
]

let dataPromise

export function getDataUrl(fileName) {
  return `${import.meta.env.BASE_URL}data/${fileName}`
}

export async function loadCsv(fileName) {
  const response = await fetch(getDataUrl(fileName))
  if (!response.ok) throw new Error(`数据加载失败：${fileName} (${response.status})`)
  const buffer = await response.arrayBuffer()
  const csvText = new TextDecoder('utf-8').decode(buffer).replace(/^\uFEFF/, '')
  // Keep CSV values as text so codes such as professional code "01" retain
  // their leading zero. Numeric fields are normalized by their consumers.
  const workbook = XLSX.read(csvText, { type: 'string', raw: true })
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  return XLSX.utils.sheet_to_json(sheet, { defval: '' })
}

export function loadAllData() {
  if (!dataPromise) {
    const currentData = Promise.all(
      Object.entries(DATA_FILES).map(async ([key, file]) => [key, await loadCsv(file)]),
    ).then(Object.fromEntries)
    const historicalData = Promise.all(
      HISTORICAL_RANK_FILES.map(async ({ year, subject, file }) => ({
        year,
        subject,
        rows: await loadCsv(file),
      })),
    )

    dataPromise = Promise.all([currentData, historicalData]).then(([data, rankSets]) => {
      const historicalRanks = {
        2023: { physics: [], history: [] },
        2024: { physics: [], history: [] },
        2025: { physics: [], history: [] },
      }
      rankSets.forEach(({ year, subject, rows }) => {
        historicalRanks[year][subject] = rows
      })
      return { ...data, historicalRanks }
    })
  }
  return dataPromise
}

export function resetDataCache() {
  dataPromise = undefined
}
