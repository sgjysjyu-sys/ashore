<script setup>
defineProps({ rows: { type: Array, default: () => [] } })
defineEmits(['add'])

const numberValue = (value) => {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : undefined
}
const formatNumber = (value) => numberValue(value)?.toLocaleString() || '-'
const formatMoney = (value) => numberValue(value) ? `${Number(value).toLocaleString()} 元/年` : '-'

function historyValue(history, year, field) {
  const row = history?.[year] || history?.[String(year)] || {}
  const aliases = {
    minScore: ['minScore', 'min_score'],
    minRank: ['minRank', 'min_rank'],
    avgScore: ['avgScore', 'avg_score'],
    avgRank: ['avgRank', 'avg_rank'],
  }
  const key = aliases[field]?.find((name) => row[name] !== undefined && row[name] !== '')
  return key ? row[key] : undefined
}

function historySummary(history, year) {
  const score = historyValue(history, year, 'minScore')
  const rank = historyValue(history, year, 'minRank')
  return score || rank ? `${score || '-'} / ${formatNumber(rank)}` : '-'
}

function groupHistory2025(item) {
  const row = item.history?.[2025] || item.history?.['2025'] || {}
  const score = row.min_score ?? row.minScore ?? item.groupMinScore2025
  const rank = row.min_rank ?? row.minRank ?? item.groupMinRank2025
  const count = numberValue(item.groupAdmittedCount2025)
  const scoreRank = score || rank ? `${score || '-'} / ${formatNumber(rank)}` : '-'
  return count ? `${count.toLocaleString()} 人 · ${scoreRank}` : scoreRank
}

function rankRange(item) {
  const min = numberValue(item.estimatedRankMin)
  const max = numberValue(item.estimatedRankMax)
  if (!min && !max) return '-'
  if (!min || !max || min === max) return formatNumber(min || max)
  return `${min.toLocaleString()}–${max.toLocaleString()}`
}

function majorName(major) {
  return major?.majorFullName || major?.majorName || '-'
}

const rowKey = (row) => `${row.subject}:${row.groupCode}`
</script>

<template>
  <el-table :data="rows" empty-text="暂无推荐数据" stripe border :row-key="rowKey">
    <el-table-column type="expand" width="52">
      <template #default="scope">
        <div class="major-detail">
          <div class="detail-heading">
            <strong>匹配专业明细</strong>
            <span>{{ scope.row.dataBasis || '2026 专业预估位次，历史数据用于辅助判断' }}</span>
          </div>
          <el-table :data="scope.row.matchedMajors || []" size="small" border empty-text="暂无专业明细">
            <el-table-column prop="majorCode" label="专业代码" width="100" />
            <el-table-column label="专业名称" min-width="230"><template #default="majorScope">{{ majorName(majorScope.row) }}</template></el-table-column>
            <el-table-column label="2026 预估位次" width="135"><template #default="majorScope">{{ formatNumber(majorScope.row.estimatedRank) }}</template></el-table-column>
            <el-table-column label="2025 最低分 / 位次" width="165"><template #default="majorScope">{{ historySummary(majorScope.row.history, 2025) }}</template></el-table-column>
            <el-table-column label="2024 最低分 / 位次" width="165"><template #default="majorScope">{{ historySummary(majorScope.row.history, 2024) }}</template></el-table-column>
            <el-table-column label="2023 最低分 / 位次" width="165"><template #default="majorScope">{{ historySummary(majorScope.row.history, 2023) }}</template></el-table-column>
          </el-table>
        </div>
      </template>
    </el-table-column>
    <el-table-column fixed prop="category" label="类型" width="90"><template #default="scope"><el-tag :type="scope.row.categoryType">{{ scope.row.category }}</el-tag></template></el-table-column>
    <el-table-column label="院校" min-width="205"><template #default="scope"><strong>{{ scope.row.schoolName }}</strong><div class="subtle">{{ scope.row.schoolCode }} · {{ scope.row.city }} · {{ scope.row.schoolType }}</div></template></el-table-column>
    <el-table-column prop="groupCode" label="专业组" width="105" />
    <el-table-column label="代表专业" min-width="210"><template #default="scope"><strong>{{ majorName(scope.row.representativeMajor) }}</strong><div class="subtle">代码 {{ scope.row.representativeMajor?.majorCode || '-' }}</div></template></el-table-column>
    <el-table-column label="2026 参考位次" width="140"><template #default="scope"><strong>{{ formatNumber(scope.row.referenceRank) }}</strong><div class="subtle">范围 {{ rankRange(scope.row) }}</div></template></el-table-column>
    <el-table-column label="2025 组录取数 · 最低分 / 位次" width="220"><template #default="scope">{{ groupHistory2025(scope.row) }}</template></el-table-column>
    <el-table-column label="数据置信度" width="115"><template #default="scope"><el-tag :type="scope.row.confidenceType || 'info'" effect="plain">{{ scope.row.confidence || '待核验' }}</el-tag></template></el-table-column>
    <el-table-column prop="planCount" label="2026 计划" width="105" />
    <el-table-column label="学费" width="130"><template #default="scope">{{ formatMoney(scope.row.tuition) }}</template></el-table-column>
    <el-table-column label="风险标签" min-width="190"><template #default="scope"><div class="risk-cell"><el-tag v-for="risk in (scope.row.risks || [])" :key="risk" type="danger" effect="plain" size="small">{{ risk }}</el-tag><span v-if="!scope.row.risks?.length">无</span></div></template></el-table-column>
    <el-table-column prop="recommendReason" label="推荐理由" min-width="280" show-overflow-tooltip />
    <el-table-column fixed="right" label="操作" width="105"><template #default="scope"><el-button type="primary" link @click="$emit('add', scope.row)">加入志愿</el-button></template></el-table-column>
  </el-table>
</template>

<style scoped>
.risk-cell { display: flex; flex-wrap: wrap; gap: 4px; }
.subtle { margin-top: 4px; color: #8a94a6; font-size: 12px; font-weight: 400; }
.major-detail { padding: 10px 52px 20px; background: #f8faff; }
.detail-heading { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 10px; color: #536078; }
.detail-heading span { color: #8590a4; font-size: 12px; }
</style>
