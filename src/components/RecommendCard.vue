<script setup>
defineProps({ item: { type: Object, required: true } })
defineEmits(['add'])

const formatNumber = (value) => {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number.toLocaleString() : '-'
}
const majorName = (item) => item.representativeMajor?.majorFullName || item.representativeMajor?.majorName || item.majors || '-'
const rankRange = (item) => {
  const min = Number(item.estimatedRankMin)
  const max = Number(item.estimatedRankMax)
  if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max <= 0) return '-'
  return min === max ? min.toLocaleString() : `${min.toLocaleString()}–${max.toLocaleString()}`
}
const groupHistory = (item) => {
  const row = item.history?.[2025] || item.history?.['2025'] || {}
  const score = row.min_score ?? row.minScore ?? item.groupMinScore2025
  const rank = row.min_rank ?? row.minRank ?? item.groupMinRank2025
  const count = Number(item.groupAdmittedCount2025)
  const scoreRank = score || rank ? `${score || '-'} / ${formatNumber(rank)}` : '-'
  return Number.isFinite(count) && count > 0 ? `${count.toLocaleString()} 人 · ${scoreRank}` : scoreRank
}
</script>

<template>
  <article class="recommend-card surface-card">
    <div class="card-top"><div><el-tag :type="item.categoryType || 'primary'">{{ item.category || '待评估' }}</el-tag><span class="code">{{ item.groupCode }}</span></div><el-button type="primary" plain @click="$emit('add', item)">加入志愿</el-button></div>
    <h3>{{ item.schoolName }}</h3>
    <p class="major-name"><strong>{{ majorName(item) }}</strong><span v-if="item.representativeMajor?.majorCode">专业代码 {{ item.representativeMajor.majorCode }}</span></p>
    <div class="rank-panel">
      <div><span>2026 参考位次</span><strong>{{ formatNumber(item.referenceRank) }}</strong></div>
      <div><span>匹配专业位次范围</span><strong>{{ rankRange(item) }}</strong></div>
      <div><span>2025 组录取数 · 最低分 / 位次</span><strong>{{ groupHistory(item) }}</strong></div>
    </div>
    <div class="meta"><span>{{ item.city }}</span><span>{{ item.schoolType }}</span><span>院校代码 {{ item.schoolCode }}</span><span>计划 {{ item.planCount }} 人</span><span>学费 {{ Number(item.tuition || 0).toLocaleString() }} 元/年</span></div>
    <div class="confidence"><span>数据置信度</span><el-tag :type="item.confidenceType || 'info'" effect="plain" size="small">{{ item.confidence || '待核验' }}</el-tag></div>
    <div v-if="item.risks?.length" class="risks"><el-tag v-for="risk in item.risks" :key="risk" type="danger" effect="plain" size="small">{{ risk }}</el-tag></div>
    <p class="reason">{{ item.recommendReason }}</p>
  </article>
</template>

<style scoped>
.recommend-card { padding: 20px; }
.recommend-card h3 { margin: 14px 0 8px; font-size: 18px; }
.recommend-card p { margin: 0; color: #68748a; line-height: 1.6; }
.card-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.code { margin-left: 9px; color: #8791a3; font-size: 13px; }
.major-name { display: flex; flex-direction: column; gap: 3px; }
.major-name span { color: #8a94a6; font-size: 12px; }
.rank-panel { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 16px; }
.rank-panel div { border-radius: 9px; background: #f3f6fd; padding: 10px; }
.rank-panel span, .confidence > span { display: block; color: #8490a5; font-size: 11px; }
.rank-panel strong { display: block; margin-top: 5px; color: #3152bd; font-size: 13px; }
.meta { display: flex; flex-wrap: wrap; gap: 8px 16px; margin-top: 16px; color: #59677f; font-size: 13px; }
.confidence { display: flex; align-items: center; gap: 8px; margin-top: 14px; }
.risks { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 14px; }
.recommend-card .reason { margin-top: 12px; color: #7b6341; font-size: 13px; }
@media (max-width: 420px) { .rank-panel { grid-template-columns: 1fr; } }
</style>
