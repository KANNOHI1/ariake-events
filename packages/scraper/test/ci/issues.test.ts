/**
 * ワークフローから呼ぶ Issue 関連の処理（`.github/scripts/issues.cjs`）。
 * 失敗したときにしか動かない処理なので、動かしてみる機会が無いまま壊れないよう、ここで確かめる。
 */
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

interface AlertResults {
  scrapeResult: string
  deployResult: string
  exitCode: string
  report: string
}
type Decision = { action: 'recovered' } | { action: 'alert'; body: string }
type Outcome = Decision & { issueNumber: number | null; created: boolean; labels: string[]; closed: number[] }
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
  decideAlert(input: AlertResults & { runUrl: string }): Decision
  ensureLabel(github: unknown, repo: unknown, label: Label): Promise<void>
  syncAlertIssue(args: {
    github: unknown
    context: unknown
    results: AlertResults
    title?: string
    preface?: string
    warn?: (message: string) => void
  }): Promise<Outcome>
  testAlertChannel(args: {
    github: unknown
    context: unknown
    wait?: (ms: number) => Promise<void>
    warn?: (message: string) => void
  }): Promise<{ number: number; attempts: number }>
  buildTransportReminder(now: Date): { title: string; body: string }
  createTransportReminder(args: { github: unknown; context: unknown; now?: Date }): Promise<number>
}

const require = createRequire(import.meta.url)
const issues = require('../../../../.github/scripts/issues.cjs') as IssuesModule

const CONTEXT = { serverUrl: 'https://github.example', repo: { owner: 'someone', repo: 'ariake-events' }, runId: 42 }
const RUN_URL = 'https://github.example/someone/ariake-events/actions/runs/42'
const OK: AlertResults = { scrapeResult: 'success', deployResult: 'success', exitCode: '0', report: '' }

interface FakeIssue {
  number: number
  title: string
  body: string
  state: 'open' | 'closed'
  labels: Array<{ name: string }>
  comments: string[]
  pull_request?: object
}
type Call = [name: string, args: Record<string, unknown>]

interface FakeOptions {
  issues?: Array<Partial<FakeIssue> & { number: number }>
  /** createLabel が返すエラーの HTTP ステータス */
  labelError?: number
  /** 作成時にラベルが黙って外される（権限不足のときの GitHub の振る舞い） */
  dropLabels?: boolean
  /** この名前の呼び出しを失敗させる */
  failOn?: string
  /** 作ったばかりの Issue が、ラベルでの検索に出てくるまでの検索回数（実際の GitHub でも反映に数秒かかる） */
  listLag?: number
}

/** GitHub の Issue API の代役。呼び出しを記録し、Issue の状態（開閉・本文・コメント）を持つ。 */
function fakeGithub(options: FakeOptions = {}) {
  const calls: Call[] = []
  const store: FakeIssue[] = (options.issues ?? []).map((issue) => ({
    title: issues.ALERT_TITLE,
    body: '',
    state: 'open',
    labels: [{ name: issues.ALERT_LABEL }],
    comments: [],
    ...issue,
  }))
  const notYetListed = new Map<number, number>()
  let nextNumber = 100

  const record = (name: string, args: Record<string, unknown>) => {
    calls.push([name, args])
    if (options.failOn === name) throw Object.assign(new Error(`${name} failed`), { status: 500 })
  }
  const find = (number: unknown) => {
    const issue = store.find((entry) => entry.number === number)
    if (!issue) throw Object.assign(new Error('Not Found'), { status: 404 })
    return issue
  }

  const api = {
    createLabel: async (args: Record<string, unknown>) => {
      record('createLabel', args)
      if (options.labelError) throw Object.assign(new Error('label'), { status: options.labelError })
    },
    listForRepo: async (args: Record<string, unknown>) => {
      record('listForRepo', args)
      const data = store.filter((issue) => {
        if (args.state !== 'all' && issue.state !== args.state) return false
        if (!issue.labels.some((label) => label.name === args.labels)) return false
        const remaining = notYetListed.get(issue.number) ?? 0
        if (remaining > 0) notYetListed.set(issue.number, remaining - 1)
        return remaining === 0
      })
      return { data }
    },
    create: async (args: Record<string, unknown>) => {
      record('create', args)
      const labels = options.dropLabels ? [] : (args.labels as string[]).map((name) => ({ name }))
      const issue: FakeIssue = {
        number: nextNumber++,
        title: args.title as string,
        body: args.body as string,
        state: 'open',
        labels,
        comments: [],
      }
      store.push(issue)
      if (options.listLag) notYetListed.set(issue.number, options.listLag)
      return { data: issue }
    },
    update: async (args: Record<string, unknown>) => {
      record('update', args)
      const issue = find(args.issue_number)
      if (typeof args.body === 'string') issue.body = args.body
      if (args.state === 'closed') issue.state = 'closed'
      return { data: issue }
    },
    createComment: async (args: Record<string, unknown>) => {
      record('createComment', args)
      find(args.issue_number).comments.push(args.body as string)
      return { data: {} }
    },
  }
  return {
    github: { rest: { issues: api } },
    calls,
    store,
    open: () => store.filter((issue) => issue.state === 'open'),
    names: () => calls.map(([name]) => name),
  }
}

/** 待ち時間を実際には待たず、何ミリ秒待とうとしたかだけを記録する */
const recordWaits = () => {
  const waits: number[] = []
  return { waits, wait: async (ms: number) => void waits.push(ms) }
}

describe('decideAlert: 取得・配置の結果から、通知の内容を決める', () => {
  const decide = (overrides: Partial<AlertResults>) => issues.decideAlert({ ...OK, runUrl: RUN_URL, ...overrides })
  const bodyOf = (overrides: Partial<AlertResults>) => {
    const decision = decide(overrides)
    if (decision.action !== 'alert') throw new Error(`通知になるはずが ${decision.action}`)
    return decision.body
  }

  it('すべて正常なら「復旧」', () => {
    expect(decide({})).toEqual({ action: 'recovered' })
  })

  it('取得ジョブが制限時間を超えて打ち切られた（cancelled）ときは、黙らずに知らせる', () => {
    // ジョブの timeout-minutes を超えると、結果は failure ではなく cancelled になる。
    // 人が実行を止めたときは、通知のジョブ自体が動かない（下の「ワークフローの配線」で確かめている）
    const body = bodyOf({ scrapeResult: 'cancelled', deployResult: 'skipped', exitCode: '' })
    expect(body).toContain('取得ジョブが制限時間内に終わらず、イベント情報を更新できませんでした')
    expect(body).not.toContain('配置ジョブ')
  })

  it('配置ジョブが打ち切られた（cancelled）ときも知らせる', () => {
    const body = bodyOf({ deployResult: 'cancelled' })
    expect(body).toContain('配置ジョブが終わりませんでした')
    expect(body).toContain('サイトに反映されていない可能性があります')
  })

  it('取得に失敗・警告がある（終了コード 2）ときは、報告を添えて知らせる', () => {
    const body = bodyOf({ exitCode: '2', report: '| 施設 | 状態 |\n| 有明ガーデン | 失敗 |' })
    expect(body).toContain('失敗または確認が必要な項目が出ています')
    expect(body).toContain('| 有明ガーデン | 失敗 |')
    expect(body).toContain(`実行ログ: ${RUN_URL}`)
    expect(body).not.toContain('取得ジョブが')
    expect(body).not.toContain('配置ジョブが')
  })

  it('終了コード 2 はバス時刻表だけの失敗でも起きるので、サイト上の表示は、イベントとバスを分けて説明する', () => {
    const body = bodyOf({ exitCode: '2', report: 'バス時刻表: ❌ 更新できませんでした' })
    expect(body).toContain('イベント情報またはバス時刻表の自動取得で')
    // バス時刻表は、取得に失敗した直後には画面に何も出ない（30時間を超えて止まると出る）。「サイト上にも出る」と言い切らない
    expect(body).toContain('バス時刻表は更新が30時間を超えて止まると時刻表の上に、その旨が出ます')
  })

  it('取得ジョブ自体が失敗したときは、データを更新できなかったことを知らせる', () => {
    // 取得ジョブが失敗すると、配置ジョブは実行されない（skipped）。配置の失敗としては数えない
    const body = bodyOf({ scrapeResult: 'failure', deployResult: 'skipped', exitCode: '' })
    expect(body).toContain('取得ジョブが失敗し、イベント情報を更新できませんでした')
    expect(body).not.toContain('配置ジョブが')
  })

  it('配置に失敗したときは、サイトに反映されていないことを知らせる', () => {
    expect(bodyOf({ deployResult: 'failure' })).toContain(
      '配置ジョブが失敗しました。データは更新済みですが、サイトには反映されていません。'
    )
  })

  it('取得に警告があり、配置にも失敗したときは、両方を知らせる', () => {
    const body = bodyOf({ exitCode: '2', deployResult: 'failure' })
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
  const sync = (fake: ReturnType<typeof fakeGithub>, results: Partial<AlertResults>, extra: { warn?: (message: string) => void } = {}) =>
    issues.syncAlertIssue({ github: fake.github, context: CONTEXT, results: { ...OK, ...results }, ...extra })

  it('問題があり、開いている Issue が無ければ、ラベル付きで作る', async () => {
    const fake = fakeGithub()
    const outcome = await sync(fake, { exitCode: '2', report: '報告' })
    expect(fake.names()).toEqual(['createLabel', 'listForRepo', 'create'])
    expect(fake.open()).toHaveLength(1)
    expect(fake.open()[0]).toMatchObject({ title: issues.ALERT_TITLE, labels: [{ name: issues.ALERT_LABEL }] })
    expect(fake.open()[0]?.body).toContain('報告')
    expect(fake.open()[0]?.body).toContain(`実行ログ: ${RUN_URL}`)
    expect(outcome).toMatchObject({ action: 'alert', created: true, issueNumber: fake.open()[0]?.number })
  })

  it('開いている Issue だけを探す（閉じた通知を書き換え続けない）', async () => {
    const fake = fakeGithub({ issues: [{ number: 7, state: 'closed' }] })
    const outcome = await sync(fake, { exitCode: '2' })
    expect(fake.calls[1]).toEqual(['listForRepo', expect.objectContaining({ state: 'open', labels: issues.ALERT_LABEL })])
    expect(outcome.created).toBe(true)
    expect(fake.open().map((issue) => issue.number)).toEqual([100])
  })

  it('すでに開いていれば、新しく作らずに本文を書き換える（実行のたびに Issue を増やさない）', async () => {
    const fake = fakeGithub({ issues: [{ number: 7 }] })
    const outcome = await sync(fake, { exitCode: '2', report: '2回目' })
    expect(fake.names()).toEqual(['createLabel', 'listForRepo', 'update'])
    expect(fake.store).toHaveLength(1)
    expect(fake.store[0]?.body).toContain('2回目')
    expect(outcome).toMatchObject({ created: false, issueNumber: 7 })
  })

  it('2回続けて問題があっても、Issue は1件のまま', async () => {
    const fake = fakeGithub()
    await sync(fake, { exitCode: '2' })
    await sync(fake, { exitCode: '2' })
    expect(fake.store).toHaveLength(1)
  })

  it('正常に戻ったら、実行ログへのリンクをコメントして閉じる', async () => {
    const fake = fakeGithub({ issues: [{ number: 7 }] })
    const outcome = await sync(fake, {})
    expect(fake.names()).toEqual(['createLabel', 'listForRepo', 'createComment', 'update'])
    expect(fake.store[0]?.comments).toEqual([`全施設の取得と配置が正常に戻りました。\n\n実行ログ: ${RUN_URL}`])
    expect(fake.calls[3]?.[1]).toMatchObject({ issue_number: 7, state: 'closed', state_reason: 'completed' })
    expect(fake.open()).toHaveLength(0)
    expect(outcome.closed).toEqual([7])
  })

  it('正常で、開いている Issue も無ければ、何も書き込まない', async () => {
    const fake = fakeGithub()
    await sync(fake, {})
    expect(fake.names()).toEqual(['createLabel', 'listForRepo'])
  })

  it('取得ジョブが制限時間で打ち切られたときは、Issue を作る', async () => {
    const fake = fakeGithub()
    await sync(fake, { scrapeResult: 'cancelled', deployResult: 'skipped', exitCode: '' })
    expect(fake.open()[0]?.body).toContain('制限時間内に終わらず')
  })

  it('動作確認用の Issue（題名が違う）を、本物の通知と取り違えない', async () => {
    const fake = fakeGithub({ issues: [{ number: 5, title: issues.TEST_TITLE }] })

    // 問題あり: 動作確認用の Issue を書き換えず、通知の Issue を新しく作る
    await sync(fake, { exitCode: '2' })
    expect(fake.store.find((issue) => issue.number === 5)?.body).toBe('')
    expect(fake.open().map((issue) => issue.title)).toEqual([issues.TEST_TITLE, issues.ALERT_TITLE])

    // 復旧: 通知の Issue だけを閉じる
    await sync(fake, {})
    expect(fake.open().map((issue) => issue.number)).toEqual([5])
  })

  it('同じラベルの付いたプルリクエストを、通知の Issue と取り違えない', async () => {
    const fake = fakeGithub({ issues: [{ number: 3, pull_request: {} }] })
    const outcome = await sync(fake, { exitCode: '2' })
    expect(outcome.created).toBe(true)
  })

  it('ラベルを用意できなくても（一時的な障害など）、通知そのものは行う', async () => {
    const fake = fakeGithub({ labelError: 500 })
    const warnings: string[] = []
    const outcome = await sync(fake, { exitCode: '2' }, { warn: (message) => warnings.push(message) })
    expect(outcome.created).toBe(true)
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('scrape-alert')
  })
})

describe('testAlertChannel: 通知の経路の動作確認', () => {
  const run = (fake: ReturnType<typeof fakeGithub>, wait?: (ms: number) => Promise<void>) =>
    issues.testAlertChannel({ github: fake.github, context: CONTEXT, wait })

  it('本番と同じ処理で「作る → 書き換える → 復旧で閉じる」を通し、Issue を開いたままにしない', async () => {
    const fake = fakeGithub()
    const { waits, wait } = recordWaits()
    const result = await run(fake, wait)

    expect(fake.store).toHaveLength(1) // 2回目の通知で、もう1件作っていない
    const issue = fake.store[0] as FakeIssue
    expect(result).toEqual({ number: issue.number, attempts: 1 })
    expect(issue.title).toBe(issues.TEST_TITLE)
    expect(issue.labels).toEqual([{ name: issues.ALERT_LABEL }])
    expect(issue.body).toContain('これは通知の動作確認（テスト）です')
    expect(issue.body).toContain(`実行ログ: ${RUN_URL}`)
    expect(issue.comments).toHaveLength(1)
    expect(issue.state).toBe('closed')
    expect(fake.names().filter((name) => name === 'create')).toHaveLength(1)
    expect(waits).toEqual([])
  })

  it('作った直後はラベルでの検索に出てこなくても、待って確かめ直す（GitHub 側の反映に数秒かかる）', async () => {
    const fake = fakeGithub({ listLag: 2 })
    const { waits, wait } = recordWaits()
    const result = await run(fake, wait)
    expect(result.attempts).toBe(3)
    expect(waits).toEqual([5000, 5000])
    expect(fake.store).toHaveLength(1)
    expect(fake.open()).toHaveLength(0)
  })

  it('待っても検索に出てこなければ、失敗として知らせる（動作確認用の Issue は閉じる）', async () => {
    const fake = fakeGithub({ listLag: 99 })
    const { waits, wait } = recordWaits()
    await expect(run(fake, wait)).rejects.toThrow(/ラベル scrape-alert で見つけられません/)
    expect(waits).toHaveLength(5) // 6回検索し、その間に5回待つ
    expect(fake.open()).toHaveLength(0)
  })

  it('ラベルが付かなかったら失敗として知らせる（それでも動作確認用の Issue は閉じる）', async () => {
    const fake = fakeGithub({ dropLabels: true })
    await expect(run(fake)).rejects.toThrow(/ラベル scrape-alert が付いていません/)
    expect(fake.open()).toHaveLength(0)
  })

  it('途中の呼び出しが失敗しても、動作確認用の Issue は閉じる', async () => {
    const fake = fakeGithub({ failOn: 'createComment' })
    await expect(run(fake)).rejects.toThrow(/createComment failed/)
    expect(fake.open()).toHaveLength(0)
  })

  it('前回の動作確認で残った Issue があれば、先に閉じてから新しく作る', async () => {
    const fake = fakeGithub({ issues: [{ number: 5, title: issues.TEST_TITLE }] })
    const result = await run(fake)
    expect(result.number).toBe(100)
    expect(fake.open()).toHaveLength(0)
  })

  it('開いている本物の通知には触れない', async () => {
    const fake = fakeGithub({ issues: [{ number: 7, body: '本物の通知' }] })
    await run(fake)
    const real = fake.store.find((issue) => issue.number === 7)
    expect(real).toMatchObject({ state: 'open', body: '本物の通知', comments: [] })
  })
})

describe('交通データの見直しリマインダー', () => {
  it('題名に、日本時間の年・月を入れる', () => {
    expect(issues.buildTransportReminder(new Date('2027-04-01T00:07:00Z')).title).toBe('🚏 [定期] 2027年4月の「会場への行き方」の確認')
    expect(issues.buildTransportReminder(new Date('2026-10-01T00:07:00Z')).title).toContain('2026年10月')
    // UTC ではまだ 12/31 でも、日本時間では翌年の 1/1
    expect(issues.buildTransportReminder(new Date('2026-12-31T15:30:00Z')).title).toContain('2027年1月')
  })

  it('確認する対象のファイルを示す（自動で作り直すバス時刻表は、対象にしない）', () => {
    const { body } = issues.buildTransportReminder(new Date('2027-04-01T00:07:00Z'))
    expect(body).toContain('packages/web/src/data/access.ts')
    expect(body).toContain('ACCESS_CHECKED_ON')
    expect(body).toContain('バス時刻表は、都バスの公式オープンデータから毎日自動で作り直している')
  })

  it('Issue をラベル付きで作る', async () => {
    const fake = fakeGithub()
    await issues.createTransportReminder({ github: fake.github, context: CONTEXT, now: new Date('2027-04-01T00:07:00Z') })
    expect(fake.names()).toEqual(['createLabel', 'listForRepo', 'create'])
    expect(fake.calls.at(-1)?.[1]).toMatchObject({ labels: [issues.REMINDER_LABEL], title: expect.stringContaining('2027年4月') })
  })

  it('同じ題名の Issue が開いていれば、重ねて作らない', async () => {
    const fake = fakeGithub()
    const now = new Date('2027-04-01T00:07:00Z')
    const first = await issues.createTransportReminder({ github: fake.github, context: CONTEXT, now })
    const second = await issues.createTransportReminder({ github: fake.github, context: CONTEXT, now })
    expect(second).toBe(first)
    expect(fake.store).toHaveLength(1)
  })

  it('前回の見直しの Issue を閉じていれば、次の回は新しく作る', async () => {
    const fake = fakeGithub()
    const now = new Date('2027-04-01T00:07:00Z')
    const first = await issues.createTransportReminder({ github: fake.github, context: CONTEXT, now })
    ;(fake.store[0] as FakeIssue).state = 'closed'
    const second = await issues.createTransportReminder({ github: fake.github, context: CONTEXT, now })
    expect(second).not.toBe(first)
  })
})
