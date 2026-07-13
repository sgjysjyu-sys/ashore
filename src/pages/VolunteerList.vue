<script setup>
import { computed, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import VolunteerCart from '../components/VolunteerCart.vue'
import { loadAllData } from '../utils/dataLoader'
import { clearVolunteers, getVolunteerKey, loadVolunteers, moveVolunteer, removeVolunteer, VOLUNTEER_LIMIT } from '../utils/storage'
import { exportVolunteerList } from '../utils/exportExcel'

const items = ref(loadVolunteers())
const validGroupKeys = ref()
const checking = ref(true)
const displayItems = computed(() => items.value.map((item) => ({
  ...item,
  needsReview: validGroupKeys.value instanceof Set && !validGroupKeys.value.has(getVolunteerKey(item)),
})))
const reviewCount = computed(() => displayItems.value.filter((item) => item.needsReview).length)

const formatNumber = (value) => {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number.toLocaleString() : '-'
}
const majorName = (item) => item.intendedMajor?.majorFullName || item.intendedMajor?.majorName
  || item.representativeMajor?.majorFullName || item.representativeMajor?.majorName || item.majors || '-'

function remove(index) {
  items.value = removeVolunteer(index)
  ElMessage.success('已删除')
}
function move(index, offset) { items.value = moveVolunteer(index, offset) }
async function clearAll() {
  if (!items.value.length) return
  try {
    await ElMessageBox.confirm('确定清空全部志愿吗？此操作不可撤销。', '清空志愿清单', { type: 'warning' })
    clearVolunteers()
    items.value = []
    ElMessage.success('已清空')
  } catch {
    // 用户取消时保持清单不变。
  }
}
function exportFile() {
  if (!items.value.length) return ElMessage.warning('请先添加志愿')
  exportVolunteerList(displayItems.value)
  ElMessage.success('Excel 草表已生成，包含志愿草表和专业明细两张工作表')
}

onMounted(async () => {
  try {
    const data = await loadAllData()
    validGroupKeys.value = new Set((data.plans || []).map((row) => `${String(row.subject || '').trim()}:${String(row.group_code || '').trim()}`))
  } catch (error) {
    ElMessage.warning(error.message || '暂时无法核验志愿有效性')
  } finally {
    checking.value = false
  }
})
</script>

<template>
  <section>
    <header class="page-heading"><h1>志愿清单</h1><p>调整院校专业组顺序并导出 Excel 草表，最多保存 {{ VOLUNTEER_LIMIT }} 条。</p></header>
    <div class="toolbar"><VolunteerCart :count="items.length" /><div><el-button :disabled="!items.length" @click="clearAll">清空</el-button><el-button type="primary" :disabled="!items.length" @click="exportFile">导出 Excel</el-button></div></div>
    <el-alert v-if="reviewCount" class="review-alert" type="warning" :closable="false" show-icon :title="`${reviewCount} 个专业组已不在当前 2026 招生计划中，请删除或重新选择。`" />
    <div v-if="items.length" class="surface-card list-wrap" v-loading="checking">
      <el-table class="desktop-list" :data="displayItems" stripe>
        <el-table-column type="index" label="顺序" width="70" />
        <el-table-column label="状态" width="90"><template #default="scope"><el-tag v-if="scope.row.needsReview" type="warning" effect="plain">需复核</el-tag><el-tag v-else type="success" effect="plain">有效</el-tag></template></el-table-column>
        <el-table-column prop="schoolName" label="院校" min-width="180" />
        <el-table-column prop="groupCode" label="专业组" width="105" />
        <el-table-column label="代表 / 意向专业" min-width="220"><template #default="scope">{{ majorName(scope.row) }}<div class="subtle">代码 {{ scope.row.intendedMajor?.majorCode || scope.row.representativeMajor?.majorCode || '-' }}</div></template></el-table-column>
        <el-table-column label="2026 参考位次" width="135"><template #default="scope">{{ formatNumber(scope.row.referenceRank) }}</template></el-table-column>
        <el-table-column prop="confidence" label="数据置信度" width="110" />
        <el-table-column prop="category" label="类型" width="90" />
        <el-table-column label="风险" min-width="180"><template #default="scope">{{ scope.row.risks?.join('、') || '无' }}</template></el-table-column>
        <el-table-column fixed="right" label="操作" width="190"><template #default="scope"><el-button link :disabled="scope.$index === 0" @click="move(scope.$index, -1)">上移</el-button><el-button link :disabled="scope.$index === items.length - 1" @click="move(scope.$index, 1)">下移</el-button><el-button type="danger" link @click="remove(scope.$index)">删除</el-button></template></el-table-column>
      </el-table>
      <div class="mobile-list">
        <article v-for="(item, index) in displayItems" :key="item.stableKey" class="volunteer-card">
          <div class="card-top"><span>第 {{ index + 1 }} 志愿</span><el-tag v-if="item.needsReview" type="warning" effect="plain">需复核</el-tag><el-tag v-else type="success" effect="plain">有效</el-tag></div>
          <h2>{{ item.schoolName }}</h2>
          <p>{{ item.groupCode }} · {{ majorName(item) }}</p>
          <div class="card-meta"><span>{{ item.category || '待评估' }}</span><span>参考位次 {{ formatNumber(item.referenceRank) }}</span><span>置信度 {{ item.confidence || '待核验' }}</span></div>
          <div class="card-actions"><el-button link :disabled="index === 0" @click="move(index, -1)">上移</el-button><el-button link :disabled="index === items.length - 1" @click="move(index, 1)">下移</el-button><el-button type="danger" link @click="remove(index)">删除</el-button></div>
        </article>
      </div>
    </div>
    <div v-else class="surface-card empty-card"><el-empty description="暂未添加院校专业组"><RouterLink :to="{ name: 'recommend' }"><el-button type="primary">前往志愿推荐</el-button></RouterLink></el-empty></div>
    <p class="storage-note">清单仅保存在当前浏览器的 localStorage 中，不上传个人信息。更换设备或清理浏览器数据后将无法恢复。导出的 Excel 包含“志愿草表”和“专业明细”两张工作表。</p>
  </section>
</template>

<style scoped>
.toolbar { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
.toolbar :deep(.cart) { min-width: 200px; }
.list-wrap { overflow: hidden; }
.review-alert { margin-bottom: 16px; }
.subtle { margin-top: 4px; color: #8a94a6; font-size: 12px; }
.mobile-list { display: none; }
.volunteer-card { border-bottom: 1px solid #e8ecf3; padding: 18px; }
.volunteer-card:last-child { border-bottom: 0; }
.card-top, .card-actions { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.card-top > span { color: #758096; font-size: 13px; }
.volunteer-card h2 { margin: 12px 0 5px; font-size: 17px; }
.volunteer-card p { margin: 0; color: #647187; font-size: 13px; }
.card-meta { display: flex; flex-wrap: wrap; gap: 8px 14px; margin-top: 12px; color: #53617a; font-size: 12px; }
.card-actions { justify-content: flex-end; margin-top: 10px; }
.empty-card { padding: 22px; }
.storage-note { margin-top: 15px; color: #8791a4; font-size: 13px; line-height: 1.6; }
@media (max-width: 760px) { .desktop-list { display: none; }.mobile-list { display: block; } }
@media (max-width: 600px) { .toolbar { align-items: stretch; flex-direction: column; }.toolbar > div:last-child { display: flex; }.toolbar > div:last-child button { flex: 1; } }
</style>
