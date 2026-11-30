/**
 * ワークフローの「配線」（権限・実行条件・呼び出すスクリプト）。
 *
 * 通知の処理そのものは `issues.test.ts` で確かめているが、それを呼ぶ側の設定が欠けると動かない
 * （2026-10-01 の通知は、Issue を書く権限が設定に無く 403 で失敗していた）。
 * 設定ファイルを読み、欠けると通知が止まる項目を確かめる。
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { parse } from 'yaml'
import { describe, expect, it } from 'vitest'

interface Step {
  name?: string
  uses?: string
  if?: string
  run?: string
  env?: Record<string, string>
  with?: Record<string, unknown>
  'timeout-minutes'?: number
}
interface Job {
  if?: string
  needs?: string[]
  permissions?: Record<string, string>
  'timeout-minutes'?: number
  steps: Step[]
}
interface Workflow {
  on: { schedule?: Array<{ cron: string }>; workflow_dispatch?: { inputs?: Record<string, unknown> } }
  permissions?: Record<string, string>
  jobs: Record<string, Job>
}

const ROOT = new URL('../../../../', import.meta.url)
const SCRIPT_PATH = './.github/scripts/issues.cjs'

const loadWorkflow = (name: string): Workflow =>
  parse(readFileSync(new URL(`.github/workflows/${name}`, ROOT), 'utf8')) as Workflow

const issuesModule = createRequire(import.meta.url)('../../../../.github/scripts/issues.cjs') as Record<string, unknown>

const scriptOf = (step: Step): string => String(step.with?.script ?? '')
const scriptSteps = (job: Job): Step[] => job.steps.filter((step) => step.uses?.startsWith('actions/github-script@'))
const stepNamed = (job: Job, name: string): Step => {
  const step = job.steps.find((entry) => entry.name === name)
  if (!step) throw new Error(`ステップ「${name}」が無い`)
  return step
}

/** スクリプトが `require(...)` から取り出している関数名 */
function importedNames(script: string): string[] {
  const match = /const \{([^}]+)\} = require\('([^']+)'\)/.exec(script)
  if (!match) throw new Error('require が見つからない')
  expect(match[2]).toBe(SCRIPT_PATH)
  return (match[1] as string).split(',').map((name) => name.trim())
}

describe('scrape.yml: 取得状況の通知ジョブ', () => {
  const workflow = loadWorkflow('scrape.yml')
  const report = workflow.jobs.report as Job

  it('Issue を書く権限を持つ（無いと 403 で通知が黙って失敗する）', () => {
    expect(report.permissions).toEqual({ contents: 'read', issues: 'write' })
  })

  it('取得・配置が失敗しても時間切れでも動く。人が実行を止めたときだけ動かない', () => {
    expect(report.needs).toEqual(['scrape', 'deploy'])
    // always() だと、止めた実行でも動いてしまい「取得ジョブが終わらなかった」と通知してしまう
    expect(report.if).toBe('${{ !cancelled() }}')
  })

  it('最初に、通知のスクリプトを取り出す', () => {
    const checkout = report.steps[0] as Step
    expect(checkout.uses).toMatch(/^actions\/checkout@/)
    expect(checkout.with?.['sparse-checkout']).toBe('.github/scripts')
  })

  it('通知のステップは、スクリプトが実際に公開している関数を呼ぶ', () => {
    const steps = scriptSteps(report)
    expect(steps.map((step) => step.name)).toEqual(['Open or close the alert issue', 'Test the alert channel'])
    for (const step of steps) {
      for (const name of importedNames(scriptOf(step))) {
        expect(typeof issuesModule[name], `${step.name}: ${name}`).toBe('function')
        expect(scriptOf(step)).toContain(`await ${name}(`)
      }
    }
  })

  it('本物の通知は main でだけ動き、前のジョブの結果を環境変数で受け取る', () => {
    const step = stepNamed(report, 'Open or close the alert issue')
    expect(step.if).toBe("github.ref == 'refs/heads/main'")
    expect(step.env).toEqual({
      SCRAPE_RESULT: '${{ needs.scrape.result }}',
      DEPLOY_RESULT: '${{ needs.deploy.result }}',
      SCRAPE_EXIT_CODE: '${{ needs.scrape.outputs.exit_code }}',
      SCRAPE_REPORT: '${{ needs.scrape.outputs.report }}',
    })
    // スクリプトが読む環境変数は、すべて上で渡している
    const used = [...scriptOf(step).matchAll(/process\.env\.([A-Z_]+)/g)].map((match) => match[1])
    expect(used.sort()).toEqual(Object.keys(step.env ?? {}).sort())
  })

  it('取得ジョブは、通知が読む出力（終了コードと報告）を公開している', () => {
    const scrape = workflow.jobs.scrape as Job & { outputs?: Record<string, string> }
    expect(scrape.outputs).toEqual({
      exit_code: '${{ steps.scrape.outputs.exit_code }}',
      report: '${{ steps.scrape.outputs.report }}',
    })
  })

  it('動作確認は手動実行で選んだときだけ、本物の通知のあとに動く（失敗しても本物の通知を止めない）', () => {
    const names = report.steps.map((step) => step.name)
    expect(names.indexOf('Test the alert channel')).toBeGreaterThan(names.indexOf('Open or close the alert issue'))
    expect(stepNamed(report, 'Test the alert channel').if).toBe('inputs.test_alert')
    expect(workflow.on.workflow_dispatch?.inputs).toHaveProperty('test_alert')
  })

  it('一時的な API の失敗は再試行する', () => {
    for (const step of scriptSteps(report)) expect(step.with?.retries).toBe(3)
  })

  it('要確認の項目があった実行は、通知のあとで失敗（赤）にする', () => {
    const last = report.steps.at(-1) as Step
    expect(last.name).toBe('Fail when degraded')
    expect(last.if).toBe("needs.scrape.result == 'success' && needs.scrape.outputs.exit_code != '0'")
    expect(last.run).toContain('exit 1')
  })
})

describe('scrape.yml: 取得ジョブ', () => {
  const scrape = loadWorkflow('scrape.yml').jobs.scrape as Job

  it('取得ステップは、ジョブより先に時間切れになる（ジョブごと打ち切られる前に「失敗」として終わる）', () => {
    const step = stepNamed(scrape, 'Scrape')
    expect(step['timeout-minutes']).toBeGreaterThan(0)
    expect(step['timeout-minutes'] as number).toBeLessThan(scrape['timeout-minutes'] as number)
  })

  it('データをコミットする権限を持つ', () => {
    expect(scrape.permissions).toEqual({ contents: 'write' })
  })

  it('イベントとバス時刻表の両方のファイルをコミットする', () => {
    const commit = stepNamed(scrape, 'Commit and push').run ?? ''
    expect(commit).toContain('git add packages/web/public/data/events.json packages/web/src/data/bus.json')
  })
})

describe('timetable-reminder.yml: 交通データの見直しリマインダー', () => {
  const workflow = loadWorkflow('timetable-reminder.yml')
  const job = workflow.jobs['create-reminder-issue'] as Job

  it('Issue を書く権限を持つ', () => {
    expect(job.permissions).toEqual({ contents: 'read', issues: 'write' })
  })

  it('スクリプトを取り出してから、公開されている関数を呼ぶ', () => {
    expect((job.steps[0] as Step).with?.['sparse-checkout']).toBe('.github/scripts')
    const [step] = scriptSteps(job)
    expect(importedNames(scriptOf(step as Step))).toEqual(['createTransportReminder'])
    expect(typeof issuesModule.createTransportReminder).toBe('function')
    expect((step as Step).with?.retries).toBe(3)
  })

  it('4月1日と10月1日（都バスのダイヤ改正の時期）に動く', () => {
    expect(workflow.on.schedule?.map((entry) => entry.cron)).toEqual(['7 0 1 4 *', '7 0 1 10 *'])
  })
})

describe('権限の既定値', () => {
  it('どのワークフローも、既定では読み取りだけにしている（書き込みはジョブごとに明記する）', () => {
    for (const name of ['scrape.yml', 'ci.yml', 'timetable-reminder.yml']) {
      expect(loadWorkflow(name).permissions, name).toEqual({ contents: 'read' })
    }
  })
})
