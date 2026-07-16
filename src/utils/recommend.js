export const RECOMMEND_CATEGORIES = ['冲一冲', '稳一稳', '保一保', '兜底']

const CATEGORY_META = {
  '冲一冲': { type: 'warning', order: 1 },
  '稳一稳': { type: 'primary', order: 2 },
  '保一保': { type: 'success', order: 3 },
  '兜底': { type: 'info', order: 4 },
}

const CONFIDENCE_META = {
  高: { type: 'success', order: 1 },
  中: { type: 'warning', order: 2 },
  低: { type: 'info', order: 3 },
}

const text = (value) => String(value ?? '').trim()

const numberValue = (value) => {
  if (value === undefined || value === null || text(value) === '') return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

const positiveNumber = (value) => {
  const parsed = numberValue(value)
  return parsed !== undefined && parsed > 0 ? parsed : undefined
}

const isTruthy = (value) => ['是', '新增', 'true', '1', 'yes'].includes(text(value).toLowerCase())

const uniqueTexts = (values) => [...new Set(values.map(text).filter(Boolean))]

export function buildMajorKey(row) {
  return `${text(row.subject)}:${text(row.group_code ?? row.groupCode)}:${text(row.major_code ?? row.majorCode)}`
}

export function scoreToRank(score, subject, rankRows) {
  const target = positiveNumber(score)
  if (target === undefined || !rankRows?.length) return undefined
  const exact = rankRows.find((row) =>
    (!text(row.subject) || text(row.subject) === text(subject))
    && numberValue(row.score) === target
    && isReliableRankRow(row),
  )
  return exact ? (positiveNumber(exact.rank_to) ?? positiveNumber(exact.rank_from)) : undefined
}

function isReliableRankRow(row) {
  const status = `${text(row?.quality)} ${text(row?.remarks)}`
  return !/异常|anomal(?:y|ous)|abnormal/i.test(status)
}

function rankRowValue(row) {
  return positiveNumber(row?.rank_to) ?? positiveNumber(row?.rank_from)
}

function rankRowBounds(row) {
  const score = numberValue(row?.score)
  if (score === undefined) return undefined
  const scoreMax = numberValue(row?.score_max) ?? score
  return {
    min: Math.min(score, scoreMax),
    max: Math.max(score, scoreMax),
  }
}

function subjectRows(rows, subject, reliableOnly = false) {
  return (rows || []).filter((row) =>
    (!text(row.subject) || text(row.subject) === text(subject))
    && rankRowValue(row) !== undefined
    && (!reliableOnly || isReliableRankRow(row)),
  )
}

function exactRankAtScore(rows, score, subject, reliableOnly = false) {
  const matches = subjectRows(rows, subject, reliableOnly)
    .map((row) => ({ row, bounds: rankRowBounds(row) }))
    .filter(({ bounds }) => bounds && score >= bounds.min && score <= bounds.max)
    .sort((a, b) => (a.bounds.max - a.bounds.min) - (b.bounds.max - b.bounds.min))

  return matches.length ? rankRowValue(matches[0].row) : undefined
}

function curvePoints(rows, subject, reliableOnly = false) {
  const points = subjectRows(rows, subject, reliableOnly)
    .map((row) => ({ score: numberValue(row.score), rank: rankRowValue(row) }))
    .filter((point) => point.score !== undefined && point.rank !== undefined)
    .sort((a, b) => a.score - b.score)

  const unique = new Map()
  points.forEach((point) => {
    if (!unique.has(point.score)) unique.set(point.score, point)
  })
  return [...unique.values()]
}

function findScoreAnchors(rows, score, subject, reliableOnly = false) {
  const points = curvePoints(rows, subject, reliableOnly)
  let lower
  let upper
  points.forEach((point) => {
    if (point.score < score && (!lower || point.score > lower.score)) lower = point
    if (point.score > score && (!upper || point.score < upper.score)) upper = point
  })
  return { lower, upper }
}

function interpolateRank(rows, score, subject) {
  const exact = exactRankAtScore(rows, score, subject)
  if (exact !== undefined) return exact

  const { lower, upper } = findScoreAnchors(rows, score, subject)
  if (!lower || !upper || upper.score === lower.score) return undefined
  const ratio = (score - lower.score) / (upper.score - lower.score)
  return lower.rank + (upper.rank - lower.rank) * ratio
}

function historicalRows(data, year, subject) {
  const key = text(subject) === '物理' ? 'physics' : 'history'
  const chineseKey = text(subject) === '物理' ? '物理' : '历史'
  const byYear = data?.historicalRanks?.[year] ?? data?.historicalRanks?.[String(year)]
  return byYear?.[key]
    ?? byYear?.[chineseKey]
    ?? data?.historicalRanks?.[key]?.[year]
    ?? data?.historicalRanks?.[key]?.[String(year)]
    ?? data?.[`ranks${year}${key === 'physics' ? 'Physics' : 'History'}`]
    ?? []
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

function rankResolution(rank, source, method, options = {}) {
  const normalizedRank = Math.round(rank)
  const rangeMin = Math.round(options.rangeMin ?? normalizedRank)
  const rangeMax = Math.round(options.rangeMax ?? normalizedRank)
  return {
    rank: normalizedRank,
    source,
    method,
    rangeMin: Math.min(rangeMin, rangeMax),
    rangeMax: Math.max(rangeMin, rangeMax),
    confidence: options.confidence || '高',
    estimated: Boolean(options.estimated),
  }
}

/**
 * Resolve the user's province-wide rank. An explicitly entered rank always wins;
 * score-based estimates are deliberately rejected when the available curves are
 * too sparse or disagree too much.
 */
export function resolveUserRank(data, preferences) {
  const subject = text(preferences?.subject)
  const hasEnteredRank = text(preferences?.rank) !== ''
  const enteredRank = positiveNumber(preferences?.rank)
  if (hasEnteredRank && enteredRank === undefined) {
    throw new Error('全省位次必须是大于 0 的数字。')
  }
  if (enteredRank !== undefined) {
    return rankResolution(enteredRank, '用户输入', 'explicit')
  }

  const score = positiveNumber(preferences?.score)
  if (score === undefined) throw new Error('高考分数必须是大于 0 的数字。')
  const rankRows = subject === '物理' ? data?.ranksPhysics : data?.ranksHistory
  const exact = exactRankAtScore(rankRows, score, subject, true)
  if (exact !== undefined) {
    return rankResolution(exact, '2026 一分一段精确值', 'exact-2026')
  }

  const { lower, upper } = findScoreAnchors(rankRows, score, subject, true)
  if (lower && upper && upper.score - lower.score <= 5) {
    const ratio = (score - lower.score) / (upper.score - lower.score)
    const rank = lower.rank + (upper.rank - lower.rank) * ratio
    return rankResolution(rank, '2026 一分一段短距插值', 'interpolation-2026', {
      confidence: '中',
      estimated: true,
    })
  }

  const canCalibrate = score >= 150 && score <= 500
    && lower && upper
    && upper.score - lower.score <= 100
  if (canCalibrate) {
    const anchorRatio = (score - lower.score) / (upper.score - lower.score)
    const estimates = [2023, 2024, 2025].flatMap((year) => {
      const rows = historicalRows(data, year, subject)
      const historicalAtScore = interpolateRank(rows, score, subject)
      const historicalAtLower = interpolateRank(rows, lower.score, subject)
      const historicalAtUpper = interpolateRank(rows, upper.score, subject)
      if (!historicalAtScore || !historicalAtLower || !historicalAtUpper) return []

      const scaleLower = lower.rank / historicalAtLower
      const scaleUpper = upper.rank / historicalAtUpper
      const scale = scaleLower + (scaleUpper - scaleLower) * anchorRatio
      const estimate = historicalAtScore * scale
      return Number.isFinite(estimate) && estimate > 0 ? [estimate] : []
    })

    if (estimates.length >= 2) {
      const rank = median(estimates)
      const rangeMin = Math.min(...estimates)
      const rangeMax = Math.max(...estimates)
      const dispersion = (rangeMax - rangeMin) / rank
      if (dispersion <= 0.2) {
        return rankResolution(rank, '近三年曲线经 2026 锚点校准估算', 'historical-calibrated', {
          rangeMin,
          rangeMax,
          confidence: dispersion <= 0.1 ? '中' : '低',
          estimated: true,
        })
      }
    }
  }

  throw new Error('该分数缺少可靠的一分一段记录，请直接输入全省位次。')
}

export function classifyByRank(userRank, referenceRank) {
  const normalizedUserRank = positiveNumber(userRank)
  const normalizedReferenceRank = positiveNumber(referenceRank)
  if (!normalizedUserRank || !normalizedReferenceRank) return undefined

  const delta = (normalizedReferenceRank - normalizedUserRank) / normalizedUserRank
  if (delta < -0.2) return undefined
  if (delta < -0.05) return '冲一冲'
  if (delta <= 0.05) return '稳一稳'
  if (delta <= 0.25) return '保一保'
  return '兜底'
}

function groupKey(subject, groupCode) {
  return `${text(subject)}:${text(groupCode)}`
}

function createScoreMap(rows = []) {
  const map = new Map()
  rows.forEach((row) => {
    const key = groupKey(row.subject, row.group_code)
    if (!map.has(key)) map.set(key, row)
  })
  return map
}

function createMajor(row) {
  const history = {}
  for (const year of [2025, 2024, 2023]) {
    history[year] = {
      admittedCount: numberValue(row[`admitted_count_${year}`]),
      minScore: numberValue(row[`min_score_${year}`]),
      minRank: numberValue(row[`min_rank_${year}`]),
      averageScore: numberValue(row[`average_score_${year}`]),
      averageRank: numberValue(row[`average_rank_${year}`]),
      maxScore: numberValue(row[`max_score_${year}`]),
      maxRank: numberValue(row[`max_rank_${year}`]),
      previousBatch: text(row[`previous_batch_${year}`]),
      planCount: numberValue(row[`historical_plan_count_${year}`]),
    }
  }

  const historyCount = Object.values(history).filter((item) =>
    item.minRank !== undefined || item.minScore !== undefined || item.admittedCount !== undefined,
  ).length

  return {
    key: buildMajorKey(row),
    majorCode: text(row.major_code),
    majorName: text(row.major_name),
    majorFullName: text(row.major_full_name) || text(row.major_name),
    direction: text(row.direction),
    selectionRequirement: text(row.selection_requirement),
    duration: text(row.duration),
    planCount: numberValue(row.plan_count) || 0,
    tuition: numberValue(row.tuition) || 0,
    estimatedRank: positiveNumber(row.estimated_rank_2026),
    isNew: isTruthy(row.is_new),
    remarks: text(row.remarks),
    history,
    historyCount,
    raw: row,
  }
}

function matchesDirection(major, direction) {
  if (!direction) return true
  return `${major.majorName} ${major.majorFullName} ${major.direction} ${major.remarks}`.includes(direction)
}

function matchesSchoolType(row, schoolType) {
  return !schoolType || schoolType === '不限' || text(row.school_type) === schoolType
}

function matchesCity(row, city) {
  if (!city || city === '不限') return true
  if (city === '武汉') return text(row.city) === '武汉'
  if (city === '省内其他') return text(row.city) !== '武汉'
  return text(row.city) === city
}

function chooseRepresentative(majors) {
  return majors
    .filter((major) => major.estimatedRank !== undefined)
    .sort((a, b) => b.estimatedRank - a.estimatedRank
      || a.majorCode.localeCompare(b.majorCode, 'zh-CN'))[0]
}

function buildConfidence(representativeMajor, history) {
  const has2025GroupHistory = positiveNumber(history[2025]?.min_rank) !== undefined
  const hasAnyHistory = representativeMajor?.historyCount > 0
    || Object.values(history).some((row) => positiveNumber(row?.min_rank) !== undefined)

  if (representativeMajor && !representativeMajor.isNew
    && has2025GroupHistory && representativeMajor.historyCount >= 2) return '高'
  if (representativeMajor && !representativeMajor.isNew && hasAnyHistory) return '中'
  return '低'
}

function buildRisks(item) {
  const risks = []
  const majorContext = item.matchedMajors
    .map((major) => `${major.majorFullName} ${major.selectionRequirement} ${major.remarks}`)
    .join(' ')
  const context = `${item.majors} ${item.directions} ${item.remarks} ${majorContext}`
  if (item.schoolType === '民办') risks.push('民办院校')
  if (item.tuition >= 10000) risks.push('学费较高')
  if (/中外合作/.test(context)) risks.push('中外合作')
  if (/校企合作/.test(context)) risks.push('校企合作')
  if (item.planCount <= 5) risks.push('招生计划较少')
  else if ((item.representativeMajor?.planCount || 0) <= 5) risks.push('代表专业计划较少')
  if (/身体|体检|色盲|色弱|视力/.test(context)) risks.push('身体条件限制')
  if (/单科|英语成绩|数学成绩/.test(context)) risks.push('单科成绩限制')
  if (/男生|女生|性别/.test(context)) risks.push('性别限制')
  if (item.rankSpanRatio > 0.2) risks.push('组内专业位次跨度大')
  if (item.representativeMajor?.isNew) risks.push('新增专业')
  if (item.historyCount < 3 || (item.representativeMajor?.historyCount || 0) < 2) risks.push('历史数据不足')
  return uniqueTexts(risks)
}

function groupPlans(rows, preferences, scoreMaps) {
  const subject = text(preferences.subject)
  const direction = text(preferences.direction)
  const groups = new Map()

  rows
    .filter((row) => text(row.subject) === subject)
    .filter((row) => matchesSchoolType(row, text(preferences.schoolType)))
    .filter((row) => matchesCity(row, text(preferences.city)))
    .filter((row) => !preferences.jointOnly || isTruthy(row.joint_program))
    .forEach((row) => {
      const key = groupKey(row.subject, row.group_code)
      const current = groups.get(key) || { rows: [], majors: [] }
      current.rows.push(row)
      current.majors.push(createMajor(row))
      groups.set(key, current)
    })

  return [...groups.entries()].flatMap(([key, group]) => {
    const matchedMajors = group.majors.filter((major) => matchesDirection(major, direction))
    if (!matchedMajors.length) return []

    const first = group.rows[0]
    const representativeMajor = chooseRepresentative(matchedMajors)
    const estimatedRanks = matchedMajors
      .map((major) => major.estimatedRank)
      .filter((rank) => rank !== undefined)
    const estimatedRankMin = estimatedRanks.length ? Math.min(...estimatedRanks) : undefined
    const estimatedRankMax = estimatedRanks.length ? Math.max(...estimatedRanks) : undefined
    const rankSpanRatio = estimatedRankMin && estimatedRankMax
      ? (estimatedRankMax - estimatedRankMin) / estimatedRankMin
      : 0
    const history = {
      2025: scoreMaps[2025].get(key),
      2024: scoreMaps[2024].get(key),
      2023: scoreMaps[2023].get(key),
    }
    const historyCount = Object.values(history)
      .filter((row) => positiveNumber(row?.min_rank) !== undefined).length
    const groupPlanCount = Math.max(...group.rows.map((row) => numberValue(row.group_plan_count) || 0))
    const planCount = groupPlanCount || group.majors.reduce((sum, major) => sum + major.planCount, 0)
    const confidence = buildConfidence(representativeMajor, history)
    const result = {
      schoolCode: text(first.school_code),
      schoolName: text(first.school_name),
      groupCode: text(first.group_code),
      schoolType: text(first.school_type),
      city: text(first.city),
      subject,
      majors: uniqueTexts(matchedMajors.map((major) => major.majorName)).join('、'),
      directions: uniqueTexts(matchedMajors.map((major) => major.direction)).join('、'),
      planCount,
      tuition: Math.max(...matchedMajors.map((major) => major.tuition), 0),
      jointProgram: group.rows.some((row) => isTruthy(row.joint_program)),
      partnerSchool: uniqueTexts(group.rows.map((row) => row.partner_school)).join('、'),
      remarks: uniqueTexts(matchedMajors.map((major) => major.remarks)).join('；'),
      groupMajorCount: numberValue(first.group_major_count) || group.majors.length,
      groupCleanliness: text(first.group_cleanliness),
      groupAdmittedCount2025: numberValue(first.group_admitted_count_2025),
      groupMinScore2025: numberValue(first.group_min_score_2025),
      groupMinRank2025: numberValue(first.group_min_rank_2025),
      representativeMajor,
      matchedMajors,
      referenceRank: representativeMajor?.estimatedRank,
      estimatedRankMin,
      estimatedRankMax,
      rankSpanRatio,
      history,
      historyCount,
      referenceYear: representativeMajor ? 2026 : undefined,
      confidence,
      confidenceType: CONFIDENCE_META[confidence].type,
      dataBasis: '2026 专业级预估位次',
    }
    result.risks = buildRisks(result)
    return [result]
  })
}

function recommendationReason(item, userRank) {
  if (!item.referenceRank || !item.representativeMajor) {
    return '缺少 2026 专业预估位次，仅展示招生计划，不作分层判断。'
  }
  const percent = Math.abs(item.relativeDelta * 100).toFixed(1)
  const direction = item.relativeDelta >= 0 ? '靠后' : '靠前'
  const range = item.estimatedRankMin !== item.estimatedRankMax
    ? `，同组匹配专业预估位次范围 ${item.estimatedRankMin.toLocaleString()}–${item.estimatedRankMax.toLocaleString()}`
    : ''
  return `以代表专业“${item.representativeMajor.majorName}”的 2026 预估位次 ${item.referenceRank.toLocaleString()} 为主要参考${range}，较考生位次${direction} ${percent}%。数据置信度${item.confidence}，不代表录取概率。`
}

export function generateRecommendations(data, preferences) {
  const rankResult = resolveUserRank(data, preferences)
  const userRank = rankResult.rank

  const scoreMaps = {
    2025: createScoreMap(data.scores2025),
    2024: createScoreMap(data.scores2024),
    2023: createScoreMap(data.scores2023),
  }
  const candidates = groupPlans(data.plans || [], preferences, scoreMaps)
    .map((item) => {
      const relativeDelta = item.referenceRank
        ? (item.referenceRank - userRank) / userRank
        : undefined
      const category = classifyByRank(userRank, item.referenceRank)
      const endpointCategories = item.referenceRank
        ? [
            classifyByRank(rankResult.rangeMin, item.referenceRank),
            classifyByRank(rankResult.rangeMax, item.referenceRank),
          ]
        : []
      const crossesCategory = rankResult.rangeMin !== rankResult.rangeMax
        && new Set(endpointCategories.map((value) => value ?? '不推荐')).size > 1
      return {
        ...item,
        risks: uniqueTexts([...item.risks, ...(crossesCategory ? ['分层可能跨界'] : [])]),
        relativeDelta,
        category,
        categoryType: CATEGORY_META[category]?.type || 'info',
        recommendReason: recommendationReason({ ...item, relativeDelta, category }, userRank),
      }
    })

  const missingHistoryCount = candidates.filter((item) => !item.referenceRank).length
  const items = candidates
    .filter((item) => item.category)
    .sort((a, b) => a.referenceRank - b.referenceRank
      || CONFIDENCE_META[a.confidence].order - CONFIDENCE_META[b.confidence].order
      || a.schoolCode.localeCompare(b.schoolCode, 'zh-CN', { numeric: true })
      || a.groupCode.localeCompare(b.groupCode, 'zh-CN')
      || (a.representativeMajor?.majorCode || '').localeCompare(b.representativeMajor?.majorCode || '', 'zh-CN'))

  return {
    userRank,
    rankSource: rankResult.source,
    rankMethod: rankResult.method,
    rankRange: { min: rankResult.rangeMin, max: rankResult.rangeMax },
    rankRangeMin: rankResult.rangeMin,
    rankRangeMax: rankResult.rangeMax,
    rankConfidence: rankResult.confidence,
    rankEstimated: rankResult.estimated,
    rankResolution: rankResult,
    items,
    missingHistoryCount,
    missingEstimateCount: missingHistoryCount,
  }
}
