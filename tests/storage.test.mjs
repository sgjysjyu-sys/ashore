import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import {
  addVolunteer,
  clearVolunteers,
  loadVolunteers,
  moveVolunteer,
  removeVolunteer,
  saveVolunteers,
  STORAGE_KEY,
  STORAGE_SCHEMA_VERSION,
  VOLUNTEER_LIMIT,
} from '../src/utils/storage.js'

function createStorage() {
  const values = new Map()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  }
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: createStorage() })
  delete globalThis.window
  clearVolunteers()
})

test('旧数组保序迁移为 v2，并去重、截断到 20 个专业组', () => {
  const legacy = Array.from({ length: VOLUNTEER_LIMIT + 3 }, (_, index) => ({
    subject: '物理',
    groupCode: String(index + 1).padStart(2, '0'),
    schoolName: `院校 ${index + 1}`,
  }))
  legacy.splice(2, 0, { subject: '物理', groupCode: '01', schoolName: '重复项' })
  localStorage.setItem(STORAGE_KEY, JSON.stringify(legacy))

  const items = loadVolunteers()
  const payload = JSON.parse(localStorage.getItem(STORAGE_KEY))
  assert.equal(items.length, VOLUNTEER_LIMIT)
  assert.equal(items[0].schoolName, '院校 1')
  assert.equal(items[1].schoolName, '院校 2')
  assert.equal(items[2].schoolName, '院校 3')
  assert.equal(payload.schemaVersion, STORAGE_SCHEMA_VERSION)
  assert.deepEqual(payload.items.map((item) => item.groupCode), items.map((item) => item.groupCode))
})

test('按科目和专业组去重，并允许同一组代码分属不同科目', () => {
  assert.equal(addVolunteer({ subject: '物理', groupCode: 'C01', schoolName: '甲校' }).ok, true)
  const duplicate = addVolunteer({ subject: '物理', groupCode: 'C01', schoolName: '甲校' })
  assert.equal(duplicate.ok, false)
  assert.match(duplicate.reason, /已在志愿清单/)
  assert.equal(addVolunteer({ subject: '历史', groupCode: 'C01', schoolName: '甲校' }).ok, true)
  assert.equal(loadVolunteers().length, 2)
})

test('保存稳定键、代表专业和意向专业', () => {
  saveVolunteers([{
    subject: '物理',
    schoolCode: '0123',
    groupCode: 'C01',
    representativeMajor: { majorCode: '001', majorName: '计算机应用技术' },
    matchedMajors: [{ majorCode: '001', majorName: '计算机应用技术', estimatedRank: 123456 }],
  }])
  const [item] = loadVolunteers()
  assert.equal(item.stableKey, '物理:C01')
  assert.equal(item.schoolCode, '0123')
  assert.equal(item.intendedMajor.majorCode, '001')
  assert.equal(item.matchedMajors[0].estimatedRank, 123456)
})

test('排序、删除和清空在没有 window 时可用', () => {
  saveVolunteers([
    { subject: '物理', groupCode: '01', schoolName: '甲校' },
    { subject: '物理', groupCode: '02', schoolName: '乙校' },
    { subject: '物理', groupCode: '03', schoolName: '丙校' },
  ])
  assert.deepEqual(moveVolunteer(2, -1).map((item) => item.groupCode), ['01', '03', '02'])
  assert.deepEqual(removeVolunteer(0).map((item) => item.groupCode), ['03', '02'])
  clearVolunteers()
  assert.deepEqual(loadVolunteers(), [])
})
