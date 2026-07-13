# 数据字段与导入说明

当前招生计划、院校信息、2026 年专业预估位次以及 2023–2025 年录取数据，均由 `scripts/import-real-data.mjs` 从用户提供的 `工作簿3.xlsx` 转换生成。原始工作簿不会复制到仓库或部署产物中；数据来源文件名、SHA-256 和导入校验结果记录在 `import_report.json`。

工作簿按以下条件严格筛选：2026 年、湖北生源、专科批、专科层次、湖北省内院校、首选科目为物理或历史、计划人数大于零。当前验收规模为 4,949 个专业、551 个院校专业组、91 所院校和 122 个专本联合培养专业组。

## plans_2026.csv

每行代表一个专业，专业唯一键为 `subject + group_code + major_code`；同一专业组可以有多行。

- 基础字段：`year`、`subject`、`school_code`、`school_name`、`group_code`、`school_type`、`city`。
- 专业字段：`major_code`、`major_name`、`major_full_name`、`direction`、`selection_requirement`、`duration`、`plan_count`、`tuition`、`remarks`。
- 专业组字段：`group_plan_count`、`group_major_count`、`group_cleanliness`。
- 联合培养字段：`joint_program`、`partner_school`。
- 推荐字段：`estimated_rank_2026` 为工作簿给出的专业级 2026 年预估位次；`is_new` 统一为“是/否”。
- 2025 专业组字段：`group_admitted_count_2025`、`group_min_score_2025`、`group_min_rank_2025`。
- 专业历史字段：每个 2025/2024/2023 年度均包含 `admitted_count_YEAR`、`min_score_YEAR`、`min_rank_YEAR`、`average_score_YEAR`、`average_rank_YEAR`、`max_score_YEAR`、`max_rank_YEAR`、`previous_batch_YEAR`、`historical_plan_count_YEAR`。

## scores_2025.csv / scores_2024.csv / scores_2023.csv

- 通用字段：`year`、`subject`、`school_code`、`school_name`、`group_code`、`min_score`、`min_rank`。
- `source_method`：稳定的数据生成方法标识。
- `data_basis`：具体取值依据；`remarks`：使用限制说明。
- 2025 年使用工作簿中的专业组最低分和最低位次直接值。
- 2024、2023 年在当前 2026 专业组内，选择“专业历史最低位次最大”的专业记录，并绑定同一行的最低分。这是专业历史汇总参考值，不冒充官方同代码专业组投档线。

## ranks_2026_physics.csv / ranks_2026_history.csv

- `score`：分数；`rank_from`、`rank_to`：该分数对应的位次区间。
- `count`：该分数段人数；`remarks`：数据说明。
- 两份一分一段数据不是 `工作簿3.xlsx` 的内容，本次导入会原样保留，仅用于用户未填写位次时由分数辅助换算。

## schools.csv

- 基础字段：`school_code`、`school_name`、`school_type`、`city`、`region`。
- 检索字段：`featured_majors`、`joint_program`、`website`、`remarks`。
- 工作簿扩展字段：`school_tags`、`school_level`、`school_category`、`affiliation`、`admission_rules`、`charter`。

## 重新导入

在项目根目录执行：

```powershell
npm.cmd run import:data -- "C:\Users\yh041\Desktop\工作簿3.xlsx"
```

导入器会先在临时目录生成全部 CSV，检查必填字段、重复专业键、数值范围、组内一致性、计划合计及固定验收统计，并回读验证 CSV 表头和行数。全部通过后才替换正式数据；替换失败会恢复旧文件。`ranks_2026_physics.csv` 和 `ranks_2026_history.csv` 不会被改写。
