/** 実行結果を人が読む形（コンソール・GitHub Actions のサマリー・障害 Issue 本文）に整える。 */
import { getFacility, tokyoDateOf, tokyoTimeOf } from '@ariake/shared'
import type { PipelineReport } from './pipeline'

const MAX_LISTED_WARNINGS = 10

export function formatReport(report: PipelineReport): string {
  const { dataset, outcomes } = report
  const generated = new Date(dataset.generatedAt)
  const lines: string[] = [
    `## スクレイピング結果（${tokyoDateOf(generated)} ${tokyoTimeOf(generated)} JST）`,
    '',
    '| 施設 | 今回取得 | 掲載件数 | 状態 |',
    '|---|---:|---:|---|',
  ]
  for (const outcome of outcomes) {
    const state = !outcome.ok ? '❌ 取得失敗（前回データを保持）' : outcome.warnings.length > 0 ? '⚠️ 要確認' : '✅ 正常'
    lines.push(`| ${getFacility(outcome.facility).name} | ${outcome.fetched} | ${outcome.eventCount} | ${state} |`)
  }
  lines.push(`| **合計** | | **${dataset.events.length}** | |`, '')

  const failures = outcomes.filter((outcome) => !outcome.ok)
  if (failures.length > 0) {
    lines.push('### 取得に失敗した施設', '')
    for (const outcome of failures) lines.push(`- **${getFacility(outcome.facility).name}**: ${outcome.message}`)
    lines.push('')
  }

  const warned = outcomes.filter((outcome) => outcome.warnings.length > 0)
  if (warned.length > 0) {
    lines.push('### 確認が必要な項目', '')
    for (const outcome of warned) {
      lines.push(`- **${getFacility(outcome.facility).name}**（${outcome.warnings.length} 件）`)
      for (const warning of outcome.warnings.slice(0, MAX_LISTED_WARNINGS)) lines.push(`  - ${warning}`)
      if (outcome.warnings.length > MAX_LISTED_WARNINGS) {
        lines.push(`  - …ほか ${outcome.warnings.length - MAX_LISTED_WARNINGS} 件`)
      }
    }
    lines.push('')
  }

  if (!report.degraded) lines.push('すべての施設を正常に取得しました。', '')
  return lines.join('\n')
}
