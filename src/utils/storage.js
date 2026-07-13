export const VOLUNTEER_LIMIT = 20
export const STORAGE_SCHEMA_VERSION = 2
export const STORAGE_KEY = 'hubei-gaokao-volunteers'

let memoryValue = null

const text = (value) => String(value ?? '').trim()

function getStorage() {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

export function getVolunteerKey(item = {}) {
  const subject = text(item.subject)
  const groupCode = text(item.groupCode ?? item.group_code)
  return subject && groupCode ? `${subject}:${groupCode}` : ''
}

function normalizeMajor(major) {
  if (!major || typeof major !== 'object') return undefined
  const normalized = {
    key: text(major.key),
    majorCode: text(major.majorCode ?? major.major_code),
    majorName: text(major.majorName ?? major.major_name),
    majorFullName: text(major.majorFullName ?? major.major_full_name),
    direction: text(major.direction),
    selectionRequirement: text(major.selectionRequirement ?? major.selection_requirement),
    duration: text(major.duration),
    planCount: major.planCount ?? major.plan_count,
    tuition: major.tuition,
    estimatedRank: major.estimatedRank ?? major.estimated_rank_2026,
    isNew: major.isNew === true || ['是', '新增', 'true', '1', 'yes'].includes(text(major.isNew).toLowerCase()),
    remarks: text(major.remarks),
    history: major.history && typeof major.history === 'object' ? major.history : {},
    historyCount: major.historyCount,
  }
  return normalized.majorCode || normalized.majorName || normalized.majorFullName ? normalized : undefined
}

function normalizeItem(item) {
  if (!item || typeof item !== 'object') return undefined
  const subject = text(item.subject)
  const groupCode = text(item.groupCode ?? item.group_code)
  if (!subject || !groupCode) return undefined

  const representativeMajor = normalizeMajor(item.representativeMajor)
  const intendedMajor = normalizeMajor(item.intendedMajor) || representativeMajor
  const matchedMajors = Array.isArray(item.matchedMajors)
    ? item.matchedMajors.map(normalizeMajor).filter(Boolean)
    : representativeMajor ? [representativeMajor] : []

  return {
    ...item,
    subject,
    schoolCode: text(item.schoolCode ?? item.school_code),
    schoolName: text(item.schoolName ?? item.school_name),
    groupCode,
    schoolType: text(item.schoolType ?? item.school_type),
    city: text(item.city),
    stableKey: `${subject}:${groupCode}`,
    groupAdmittedCount2025: item.groupAdmittedCount2025
      ?? item.representativeMajor?.raw?.group_admitted_count_2025,
    representativeMajor,
    intendedMajor,
    matchedMajors,
  }
}

function normalizeItems(items) {
  const seen = new Set()
  const result = []
  for (const rawItem of Array.isArray(items) ? items : []) {
    const item = normalizeItem(rawItem)
    if (!item || seen.has(item.stableKey)) continue
    seen.add(item.stableKey)
    result.push(item)
    if (result.length === VOLUNTEER_LIMIT) break
  }
  return result
}

function persist(items) {
  const payload = { schemaVersion: STORAGE_SCHEMA_VERSION, items }
  const serialized = JSON.stringify(payload)
  try {
    const storage = getStorage()
    if (!storage) throw new Error('localStorage unavailable')
    storage.setItem(STORAGE_KEY, serialized)
    memoryValue = serialized
  } catch {
    memoryValue = serialized
  }
}

function notify(items) {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return
  const EventConstructor = globalThis.CustomEvent
  if (typeof EventConstructor === 'function') {
    window.dispatchEvent(new EventConstructor('volunteers-changed', { detail: items }))
  }
}

export function loadVolunteers() {
  try {
    let raw
    try {
      raw = getStorage()?.getItem(STORAGE_KEY) ?? memoryValue
    } catch {
      raw = memoryValue
    }
    if (!raw) return []
    const value = JSON.parse(raw)
    const isLegacy = Array.isArray(value)
    const items = normalizeItems(isLegacy ? value : value?.items)
    if (isLegacy || value?.schemaVersion !== STORAGE_SCHEMA_VERSION) persist(items)
    return items
  } catch {
    return []
  }
}

export function saveVolunteers(items) {
  const safeItems = normalizeItems(items)
  persist(safeItems)
  notify(safeItems)
  return safeItems
}

export function addVolunteer(item) {
  const items = loadVolunteers()
  const normalized = normalizeItem(item)
  if (!normalized) return { ok: false, reason: '志愿数据不完整，无法加入清单', items }
  if (items.some((current) => getVolunteerKey(current) === normalized.stableKey)) {
    return { ok: false, reason: '该院校专业组已在志愿清单中', items }
  }
  if (items.length >= VOLUNTEER_LIMIT) {
    return { ok: false, reason: `志愿清单最多添加 ${VOLUNTEER_LIMIT} 个专业组`, items }
  }
  return { ok: true, items: saveVolunteers([...items, normalized]) }
}

export function removeVolunteer(index) {
  const items = loadVolunteers()
  if (!Number.isInteger(index) || index < 0 || index >= items.length) return items
  items.splice(index, 1)
  return saveVolunteers(items)
}

export function moveVolunteer(index, offset) {
  const items = loadVolunteers()
  const target = index + offset
  if (!Number.isInteger(index) || !Number.isInteger(offset) || target < 0 || target >= items.length) return items
  ;[items[index], items[target]] = [items[target], items[index]]
  return saveVolunteers(items)
}

export function clearVolunteers() {
  try {
    getStorage()?.removeItem(STORAGE_KEY)
  } catch { /* 使用内存降级时无需额外处理。 */ }
  memoryValue = null
  notify([])
}
