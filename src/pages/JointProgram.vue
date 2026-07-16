<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { loadAllData } from '../utils/dataLoader'
import { resolveUserRank } from '../utils/recommend'

const loading = ref(true)
const programs = ref([])
const allData = ref()
const filters = reactive({ subject: '不限', score: undefined, rank: undefined, school: '', major: '' })
const page = ref(1)
const pageSize = 12
const text = (value) => String(value ?? '').trim()
const numberValue = (value) => {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : undefined
}
const yes = (value) => ['是', 'true', '1', 'yes'].includes(text(value).toLowerCase())
const formatNumber = (value) => numberValue(value)?.toLocaleString() || '-'
const confidenceText = (value) => {
  const normalized = text(value)
  return ({ high: '较高', medium: '中等', low: '较低', 高: '较高', 中: '中等', 低: '较低' })[normalized] || normalized
}

function normalizeRankResolution(resolution) {
  const rank = numberValue(resolution?.rank ?? resolution?.userRank)
  if (!rank) return undefined
  const rawRange = resolution?.rankRange
  const rawMin = Array.isArray(rawRange) ? rawRange[0] : rawRange?.min ?? rawRange?.rangeMin ?? rawRange?.lower
  const rawMax = Array.isArray(rawRange) ? rawRange[1] : rawRange?.max ?? rawRange?.rangeMax ?? rawRange?.upper
  const first = numberValue(rawMin ?? resolution?.rankRangeMin ?? resolution?.rangeMin)
  const second = numberValue(rawMax ?? resolution?.rankRangeMax ?? resolution?.rangeMax)
  const range = first && second
    ? { min: Math.min(first, second), max: Math.max(first, second) }
    : undefined
  const source = text(resolution?.source ?? resolution?.rankSource) || '一分一段表换算'
  const method = text(resolution?.method ?? resolution?.rankMethod)
  const estimatedFlag = resolution?.estimated ?? resolution?.rankEstimated
  const estimated = estimatedFlag === undefined
    ? /估算|插值|calibrat|interpolat/i.test(`${source} ${method}`)
    : estimatedFlag === true || ['true', '1', 'yes', '是'].includes(text(estimatedFlag).toLowerCase())
  return {
    rank,
    source,
    method,
    range,
    rangeText: range ? `${range.min.toLocaleString()}—${range.max.toLocaleString()} 位` : '',
    confidence: confidenceText(resolution?.confidence ?? resolution?.rankConfidence),
    estimated,
  }
}

const rankState = computed(() => {
  const enteredRank = numberValue(filters.rank)
  if (enteredRank) return { rank: enteredRank, source: '用户输入', estimated: false }
  if (!numberValue(filters.score)) return { rank: undefined, source: '' }
  if (filters.subject === '不限') return { rank: undefined, source: '', error: '仅填写分数时，请先选择物理或历史。' }
  if (!allData.value) return { rank: undefined, source: '' }
  try {
    const resolution = normalizeRankResolution(resolveUserRank(allData.value, {
      subject: filters.subject,
      score: filters.score,
    }))
    return resolution || { rank: undefined, source: '', error: '该分数暂时无法安全换算位次，请直接填写全省位次。' }
  } catch (error) {
    return { rank: undefined, source: '', error: error.message || '该分数暂时无法安全换算位次，请直接填写全省位次。' }
  }
})

const rankEstimateDescription = computed(() => {
  const details = []
  if (rankState.value.rangeText) details.push(`估算区间为 ${rankState.value.rangeText}`)
  if (rankState.value.confidence) details.push(`换算置信度为${rankState.value.confidence}`)
  details.push('估算结果只用于项目筛选，不是官方位次，也不代表录取概率；取得正式位次后请优先填写位次复核。')
  return details.join('；')
})

const filtered = computed(() => {
  if (rankState.value.error) return []
  const targetRank = rankState.value.rank
  return programs.value.filter((item) => (
    (filters.subject === '不限' || item.subject === filters.subject)
    && (!filters.school || item.schoolName.includes(filters.school.trim()))
    && (!filters.major || `${item.majorName} ${item.majorFullName} ${item.direction}`.includes(filters.major.trim()))
    && (!targetRank || (item.estimatedRank && item.estimatedRank >= targetRank))
  )).sort((a, b) => (a.estimatedRank || Number.MAX_SAFE_INTEGER) - (b.estimatedRank || Number.MAX_SAFE_INTEGER)
    || a.schoolName.localeCompare(b.schoolName, 'zh-CN')
    || a.groupCode.localeCompare(b.groupCode))
})
const pageRows = computed(() => filtered.value.slice((page.value - 1) * pageSize, page.value * pageSize))

function normalizeProgram(row) {
  return {
    ...row,
    subject: text(row.subject),
    schoolCode: text(row.school_code),
    schoolName: text(row.school_name),
    groupCode: text(row.group_code),
    majorCode: text(row.major_code),
    majorName: text(row.major_name),
    majorFullName: text(row.major_full_name) || text(row.major_name),
    direction: text(row.direction),
    partnerSchool: text(row.partner_school),
    planCount: numberValue(row.plan_count),
    tuition: numberValue(row.tuition),
    estimatedRank: numberValue(row.estimated_rank_2026),
    history2025Score: numberValue(row.major_2025_min_score ?? row.history_2025_min_score ?? row.min_score_2025),
    history2025Rank: numberValue(row.major_2025_min_rank ?? row.history_2025_min_rank ?? row.min_rank_2025),
    remarks: text(row.remarks),
  }
}

watch(() => [filters.subject, filters.score, filters.rank, filters.school, filters.major], () => { page.value = 1 })

onMounted(async () => {
  try {
    const data = await loadAllData()
    allData.value = data
    programs.value = (data.plans || []).filter((row) => yes(row.joint_program)).map(normalizeProgram)
  } catch (error) {
    ElMessage.error(error.message || '联合培养数据加载失败')
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <section>
    <header class="page-heading"><h1>专本联合培养</h1><p>按专业展示湖北省内专本联合培养项目，并以 2026 专业预估位次辅助筛选。</p></header>
    <el-alert title="项目和衔接政策可能调整，最终必须以 2026 官方招生计划及高校招生章程为准。" type="warning" :closable="false" show-icon />
    <div class="surface-card filters">
      <el-select v-model="filters.subject" placeholder="首选科目"><el-option v-for="v in ['不限','物理','历史']" :key="v" :label="v" :value="v" /></el-select>
      <el-input-number v-model="filters.score" :min="0" :max="750" controls-position="right" placeholder="分数" />
      <el-input-number v-model="filters.rank" :min="1" controls-position="right" placeholder="位次（优先）" />
      <el-input v-model="filters.school" clearable placeholder="学校名称" />
      <el-input v-model="filters.major" clearable placeholder="专业名称" />
    </div>
    <el-alert v-if="rankState.error" class="rank-alert" :title="rankState.error" type="error" :closable="false" show-icon />
    <div v-else class="result-meta"><span>共 {{ filtered.length }} 个专业项目</span><span v-if="rankState.source">参考位次：{{ formatNumber(rankState.rank) }}（{{ rankState.source }}）</span></div>
    <el-alert v-if="rankState.estimated" class="rank-alert" title="当前参考位次为换算估算值，请结合本人官方位次复核" :description="rankEstimateDescription" type="warning" :closable="false" show-icon />
    <div class="program-grid" v-loading="loading">
      <article v-for="item in pageRows" :key="`${item.subject}:${item.groupCode}:${item.majorCode}`" class="surface-card">
        <div class="program-top"><el-tag>专本联合培养</el-tag><span>{{ item.subject }}</span></div>
        <h2>{{ item.majorFullName }}</h2>
        <div class="rank-box"><span>2026 专业预估位次</span><strong>{{ formatNumber(item.estimatedRank) }}</strong></div>
        <dl>
          <div><dt>高职院校</dt><dd>{{ item.schoolName }}</dd></div>
          <div><dt>衔接本科</dt><dd>{{ item.partnerSchool || '见官方计划' }}</dd></div>
          <div><dt>专业组 / 专业代码</dt><dd>{{ item.groupCode }} / {{ item.majorCode || '-' }}</dd></div>
          <div><dt>2025 专业最低分 / 位次</dt><dd>{{ item.history2025Score || '-' }} / {{ formatNumber(item.history2025Rank) }}</dd></div>
          <div><dt>2026 计划 / 学费</dt><dd>{{ item.planCount || '-' }} 人 / {{ item.tuition ? `${item.tuition.toLocaleString()} 元` : '-' }}</dd></div>
        </dl>
        <p>{{ item.remarks || '具体培养方式以招生章程为准' }}</p>
      </article>
      <el-empty v-if="!loading && !pageRows.length" description="没有符合条件的联合培养项目" />
    </div>
    <el-pagination v-if="filtered.length > pageSize" v-model:current-page="page" class="pagination" background layout="prev, pager, next" :page-size="pageSize" :total="filtered.length" />
  </section>
</template>

<style scoped>
.filters { display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; margin-top: 20px; padding: 18px; }
.filters :deep(.el-input-number) { width: 100%; }
.rank-alert { margin-top: 14px; }
.result-meta { display: flex; justify-content: space-between; gap: 12px; margin-top: 16px; color: #748096; font-size: 13px; }
.program-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 310px), 1fr)); gap: 18px; margin-top: 16px; }
.program-grid article { padding: 24px; }
.program-top { display: flex; align-items: center; justify-content: space-between; color: #6d7890; font-size: 13px; }
.program-grid h2 { margin: 15px 0; font-size: 20px; }
.rank-box { display: flex; align-items: center; justify-content: space-between; border-radius: 10px; background: #eef3ff; padding: 12px 14px; color: #52617a; }
.rank-box strong { color: #2f53ca; font-size: 20px; }
dl { margin: 14px 0 0; }
dl div { display: flex; justify-content: space-between; gap: 16px; border-top: 1px solid #edf0f5; padding: 10px 0; }
dt { color: #7b869a; }
dd { margin: 0; text-align: right; font-weight: 600; }
.program-grid p { margin: 12px 0 0; color: #9a6b22; font-size: 13px; line-height: 1.6; }
.pagination { justify-content: center; margin-top: 24px; }
@media (max-width: 900px) { .filters { grid-template-columns: 1fr 1fr; } }
@media (max-width: 520px) { .filters { grid-template-columns: 1fr; }.result-meta { flex-direction: column; } }
</style>
