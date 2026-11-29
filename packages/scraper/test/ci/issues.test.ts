/**
 * ワークフローから呼ぶ Issue 関連の処理（`.github/scripts/issues.cjs`）。
 * 失敗したときにしか動かない処理なので、動かしてみる機会が無いまま壊れないよう、ここで確かめる。
 */
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

interface AlertInput {
  scrapeResult: string
  deployResult: string
  exitCode: string
  report: string
  runUrl: string
}
type Decision = { action: 'skip' } | { action: 'recovered' } | { action: 'alert'; body: string }
interface Label {
  name: string
  color: string
  description: string
}
interface IssuesModule {
  ALERT_LABEL: string
  ALERT_TITLE: string
  REMINDER_LABEL: string
  TEST_TITLE: string
  decideAlert(input: AlertInput): Decision
  ensureLabel(github: unknown, repo: unknown, label: Label): Promise<void>
  syncAlertIssue(args: { github: unknown; context: unknown; results: Omit<AlertInput, 'runUrl'> }): Promise<Decision>
  testAlertChannel(args: { github: unknown; context: unknown; wait?: (ms: number) => Promise<void> }): Promise<{ number: number; attempts: number }>
  buildTransportReminder(now: Date): { title: string; body: string }
  createTransportReminder(args: { github: unknown; context: unknown; now?: Date }): Promise<number>
}

const require = createRequire(import.meta.url)
const issues = require('../../../../.github/scripts/issues.cjs') as IssuesModule

const CONTEXT = { serverUrl: 'https://github.example', repo: { owner: 'someone', repo: 'ariake-events' }, runId: 42 }
const RUN_URL = 'https://github.example/someone/ariake-events/actions/runs/42'
const OK = { scrapeResult: 'success', deployResult: 'success', exitCode: '0', report: '' }

interface FakeIssue {
  number: number
  title: string
  labels: Array<{ name: string }>
  pull_request?: object
}
type Call = [name: string, args: Record<string, unknown>]

/**
 * GitHub の Issue API の代役。呼び出しを記録し、開いている Issue の一覧を持つ。
 * `listLag`: 作ったばかりの Issue が、ラベルでの検索に出てくるまでの検索回数（実際の GitHub でも反映に数秒かかる）。
 */
function fakeGithub(
  options: { open?: FakeIssue[]; labelError?: number; dropLabels?: boolean; failOn?: string; listLag?: number } = {}
) {
  const calls: Call[] = []
  const open: FakeIssue[] = [...(options.open ?? [])]
  const notYetListed = new Map<number, number>()
  let nextNumber = 100
  const record = (name: string, args: Record<string, unknown>) => {
    calls.push([name, args])
    if (options.failOn === name) throw Object.assign(new Error(`${name} failed`), { status: 500 })
  }
  const api = {
    createLabel: async (args: Record<string, unknown>) => {
      record('createLabel', args)
      if (options.labelError) throw Object.assign(new Error('label'), { status: options.labelError })
    },
    listForRepo: async (args: Record<string, unknown>) => {
      record('listForRepo', args)
      const visible = open.filter((issue) => {
        const remaining = notYetListed.get(issue.number) ?? 0
        if (remaining > 0) notYetListed.set(issue.number, remaining - 1)
        return remaining === 0
      })
      return { data: visible.filter((issue) => issue.labels.some((label) => label.name === args.labels)) }
    },
    create: async (args: Record<string, unknown>) => {
      record('create', args)
      const labels = options.dropLabels ? [] : (args.labels as string[]).map((name) => ({ name }))
      const issue: FakeIssue = { number: nextNumber++, title: args.title as string, labels }
      open.push(issue)
      if (options.listLag) notYetListed.set(issue.number, options.listLag)
      return { data: issue }
    },
    update: async (args: Record<string, unknown>) => {
      record('update', args)
      if (args.state === 'closed') {
        const index = open.findIndex((issue) => issue.number === args.issue_number)
        if (index !== -1) open.splice(index, 1)
      }
      return { data: {} }
    },
    createComment: async (args: Record<string, unknown>) => {
      record('createComment', args)
      return { data: {} }
    },
  }
  return { github: { rest: { issues: api } }, calls, open, names: () => calls.map(([name]) => name) }
}

const alertIssue = (number: number): FakeIssue => ({ number, title: issues.ALERT_TITLE, labels: [{ name: issues.ALERT_LABEL }] })

describe('decideAlert: 取得・配置の結果から、通知の内容を決める', () => {
  const decide = (overrides: Partial<AlertInput>) => issues.decideAlert({ ...OK, runUrl: RUN_URL, ...overrides })

  it('すべて正常なら「復旧」', () => {
    expect(decide({})).toEqual({ action: 'recovered' })
  })

  it('手動で止めた実行は、問題とも復旧とも扱わない', () => {
    expect(decide({ scrapeResult: 'cancelled' })).toEqual({ action: 'skip' })
    expect(decide({ deployResult: 'cancelled' })).toEqual({ action: 'skip' })
  })

  it('取得に失敗・警告がある（終了コード 2）ときは、報告を添えて知らせる', () => {
    const decision = decide({ exitCode: '2', report: '| 施設 | 状態 |\n| 有明ガーデン | 失敗 |' })
    expect(decision.action).toBe('alert')
    const body = (decision as { body: string }).body
    expect(body).toContain('失敗または確認が必要な項目が出ています')
    expect(body).toContain('| 有明ガーデン | 失敗 |')
    expect(body).toContain(`実行ログ: ${RUN_URL}`)
    expect(body).not.toContain('取得ジョブが失敗し')
    expect(body).not.toContain('配置ジョブが失敗')
  })

  it('取得ジョブ自体が失敗したときは、データを更新できなかったことを知らせる', () => {
    // 取得ジョブが失敗すると、配置ジョブは実行されない（skipped）。配置の失敗としては数えない。
    const decision = decide({ scrapeResult: 'failure', deployResult: 'skipped', exitCode: '' })
    const body = (decision as { body: string }).body
    expect(body).toContain('取得ジョブが失敗し、イベント情報を更新できませんでした')
    expect(body).not.toContain('配置ジョブが失敗')
  })

  it('配置に失敗したときは、サイトに反映されていないことを知らせる', () => {
    const body = (decide({ deployResult: 'failure' }) as { body: string }).body
    expect(body).toContain('配置ジョブが失敗しました。データは更新済みですが、サイトには反映されていません。')
  })

  it('取得に警告があり、配置にも失敗したときは、両方を知らせる', () => {
    const body = (decide({ exitCode: '2', deployResult: 'failure' }) as { body: string }).body
    expect(body).toContain('失敗または確認が必要な項目が出ています')
    expect(body).toContain('配置ジョブが失敗しました')
  })
})

describe('ensureLabel', () => {
  const label = { name: 'x', color: 'ffffff', description: 'd' }

  it('ラベルを作る。すでにある場合（422）は何もしない', async () => {
    const fresh = fakeGithub()
    await issues.ensureLabel(fresh.github, CONTEXT.repo, label)
    expect(fresh.calls).toEqual([['createLabel', { ...CONTEXT.repo, ...label }]])

    await expect(issues.ensureLabel(fakeGithub({ labelError: 422 }).github, CONTEXT.repo, label)).resolves.toBeUndefined()
  })

  it('権限不足（403）などは握りつぶさない', async () => {
    await expect(issues.ensureLabel(fakeGithub({ labelError: 403 }).github, CONTEXT.repo, label)).rejects.toMatchObject({ status: 403 })
  })
})

describe('syncAlertIssue: 問題があれば Issue を作り、復旧したら閉じる', () => {
  const sync = (fake: ReturnType<typeof fakeGithub>, results: Partial<AlertInput>) =>
    issues.syncAlertIssue({ github: fake.github, context: CONTEXT, results: { ...OK, ...results } })

  it('問題があり、開いている Issue が無ければ、ラベル付きで作る', async () => {
    const fake = fakeGithub()
    await sync(fake, { exitCode: '2', report: '報告' })
    expect(fake.names()).toEqual(['createLabel', 'listForRepo', 'create'])
    const created = fake.calls.at(-1)?.[1] as { title: string; labels: string[]; body: string }
    expect(created.title).toBe(issues.ALERT_TITLE)
    expect(created.labels).toEqual([issues.ALERT_LABEL])
    expect(created.body).toContain('報告')
  })

  it('すでに開いていれば、新しく作らずに本文を書き換える（実行のたびに Issue を増やさない）', async () => {
    const fake = fakeGithub({ open: [alertIssue(7)] })
    await sync(fake, { exitCode: '2', report: '2回目' })
    expect(fake.names()).toEqual(['createLabel', 'listForRepo', 'update'])
    expect(fake.calls.at(-1)?.[1]).toMatchObject({ issue_number: 7, body: expect.stringContaining('2回目') })
    expect(fake.open).toHaveLength(1)
  })

  it('2回続けて問題があっても、Issue は1件のまま', async () => {
    const fake = fakeGithub()
    await sync(fake, { exitCode: '2' })
    await sync(fake, { exitCode: '2' })
    expect(fake.open).toHaveLength(1)
    expect(fake.names().filter((name) => name === 'create')).toHaveLength(1)
  })

  it('正常に戻ったら、コメントを付けて閉じる', async () => {
    const fake = fakeGithub({ open: [alertIssue(7)] })
    await sync(fake, {})
    expect(fake.names()).toEqual(['createLabel', 'listForRepo', 'createComment', 'update'])
    expect(fake.calls[2]?.[1]).toMatchObject({ issue_number: 7, body: expect.stringContaining('正常に戻りました') })
    expect(fake.calls[3]?.[1]).toMatchObject({ issue_number: 7, state: 'closed', state_reason: 'completed' })
    expect(fake.open).toHaveLength(0)
  })

  it('正常で、開いている Issue も無ければ、何も書き込まない', async () => {
    const fake = fakeGithub()
    await sync(fake, {})
    expect(fake.names()).toEqual(['createLabel', 'listForRepo'])
  })

  it('手動で止めた実行では、GitHub に一切触れない', async () => {
    const fake = fakeGithub({ open: [alertIssue(7)] })
    await sync(fake, { scrapeResult: 'cancelled' })
    expect(fake.calls).toEqual([])
  })

  it('同じラベルの付いたプルリクエストを、通知の Issue と取り違えない', async () => {
    const pullRequest: FakeIssue = { ...alertIssue(3), pull_request: {} }
    const fake = fakeGithub({ open: [pullRequest] })
    await sync(fake, { exitCode: '2' })
    expect(fake.names()).toEqual(['createLabel', 'listForRepo', 'create'])
  })
})

describe('testAlertChannel: 通知の経路の動作確認', () => {
  /** 待ち時間を実際には待たず、何ミリ秒待とうとしたかだけを記録する */
  const recordWaits = () => {
    const waits: number[] = []
    return { waits, wait: async (ms: number) => void waits.push(ms) }
  }

  it('作成 → ラベルで検索 → 更新 → コメント → クローズを通し、Issue を開いたままにしない', async () => {
    const fake = fakeGithub()
    const { waits, wait } = recordWaits()
    const result = await issues.testAlertChannel({ github: fake.github, context: CONTEXT, wait })
    expect(fake.names()).toEqual(['createLabel', 'create', 'listForRepo', 'update', 'createComment', 'update'])
    expect(fake.calls[1]?.[1]).toMatchObject({ title: issues.TEST_TITLE, labels: [issues.ALERT_LABEL] })
    expect(fake.calls.at(-1)?.[1]).toMatchObject({ issue_number: result.number, state: 'closed' })
    expect(result.attempts).toBe(1)
    expect(waits).toEqual([])
    expect(fake.open).toHaveLength(0)
  })

  it('作った直後はラベルでの検索に出てこなくても、待って確かめ直す（GitHub 側の反映に数秒かかる）', async () => {
    const fake = fakeGithub({ listLag: 2 })
    const { waits, wait } = recordWaits()
    const result = await issues.testAlertChannel({ github: fake.github, context: CONTEXT, wait })
    expect(result.attempts).toBe(3)
    expect(waits).toEqual([5000, 5000])
    expect(fake.names()).toEqual(['createLabel', 'create', 'listForRepo', 'listForRepo', 'listForRepo', 'update', 'createComment', 'update'])
    expect(fake.open).toHaveLength(0)
  })

  it('待っても検索に出てこなければ、失敗として知らせる（テスト用の Issue は閉じる）', async () => {
    const fake = fakeGithub({ listLag: 99 })
    const { waits, wait } = recordWaits()
    await expect(issues.testAlertChannel({ github: fake.github, context: CONTEXT, wait })).rejects.toThrow(
      /ラベル scrape-alert で見つけられません/
    )
    expect(waits).toHaveLength(5) // 6回検索し、その間に5回待つ
    expect(fake.calls.at(-1)?.[1]).toMatchObject({ state: 'closed' })
    expect(fake.open).toHaveLength(0)
  })

  it('ラベルが付かなかったら失敗として知らせる（それでもテスト用の Issue は閉じる）', async () => {
    const fake = fakeGithub({ dropLabels: true })
    await expect(issues.testAlertChannel({ github: fake.github, context: CONTEXT })).rejects.toThrow(/ラベル scrape-alert が付いていません/)
    expect(fake.calls.at(-1)?.[1]).toMatchObject({ state: 'closed' })
    expect(fake.open).toHaveLength(0)
  })

  it('途中の呼び出しが失敗しても、テスト用の Issue は閉じる', async () => {
    const fake = fakeGithub({ failOn: 'createComment' })
    await expect(issues.testAlertChannel({ github: fake.github, context: CONTEXT })).rejects.toThrow(/createComment failed/)
    expect(fake.open).toHaveLength(0)
  })
})

describe('交通データの見直しリマインダー', () => {
  it('題名に、日本時間の年・月を入れる', () => {
    expect(issues.buildTransportReminder(new Date('2027-03-01T00:00:00Z')).title).toBe(
      '🚌 [定期] 2027年3月の交通データ確認（バス時刻表・会場への行き方）'
    )
    expect(issues.buildTransportReminder(new Date('2026-10-01T00:00:00Z')).title).toContain('2026年10月')
    // UTC ではまだ 12/31 でも、日本時間では翌年の 1/1
    expect(issues.buildTransportReminder(new Date('2026-12-31T15:30:00Z')).title).toContain('2027年1月')
  })

  it('確認する対象のファイルと、確認先を示す', () => {
    const { body } = issues.buildTransportReminder(new Date('2027-03-01T00:00:00Z'))
    expect(body).toContain('packages/web/src/data/busTimetable.ts')
    expect(body).toContain('packages/web/src/data/access.ts')
    expect(body).toContain('https://tobus.jp/blsys/navi')
  })

  it('Issue をラベル付きで作る', async () => {
    const fake = fakeGithub()
    await issues.createTransportReminder({ github: fake.github, context: CONTEXT, now: new Date('2027-03-01T00:00:00Z') })
    expect(fake.names()).toEqual(['createLabel', 'listForRepo', 'create'])
    expect(fake.calls.at(-1)?.[1]).toMatchObject({ labels: [issues.REMINDER_LABEL], title: expect.stringContaining('2027年3月') })
  })

  it('同じ題名の Issue が開いていれば、重ねて作らない', async () => {
    const fake = fakeGithub()
    const now = new Date('2027-03-01T00:00:00Z')
    const first = await issues.createTransportReminder({ github: fake.github, context: CONTEXT, now })
    const second = await issues.createTransportReminder({ github: fake.github, context: CONTEXT, now })
    expect(second).toBe(first)
    expect(fake.open).toHaveLength(1)
  })
})
