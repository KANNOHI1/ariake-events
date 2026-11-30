/**
 * GitHub Actions から Issue を作る処理（取得状況の通知、交通データの見直しリマインダー）。
 *
 * ワークフロー（actions/github-script）から require して使う。
 * 「何を書くか」を決める部分は GitHub に触れない関数にしてあり、`packages/scraper/test/ci/` で単体テストする。
 * 滅多に動かない処理（失敗したときだけ動く通知）ほど、動かしてみる機会が無いまま壊れやすいため。
 */

const ALERT_LABEL = 'scrape-alert'
const ALERT_TITLE = '🚨 イベント情報の自動更新に問題があります'
const TEST_TITLE = '🧪 [テスト] 取得状況の通知の動作確認'
const REMINDER_LABEL = 'maintenance'

const ALERT_LABEL_SPEC = {
  name: ALERT_LABEL,
  color: 'b60205',
  description: 'イベント情報の自動更新の異常（自動で作成・クローズされる）',
}

/**
 * ラベルが無ければ作る。
 * 存在しないラベルを付けて Issue を作ると、権限によってはラベルが黙って外される。
 * そうなると「ラベルで前回の Issue を探す」処理が毎回空振りし、実行のたびに Issue が増える。
 */
async function ensureLabel(github, repo, { name, color, description }) {
  try {
    await github.rest.issues.createLabel({ ...repo, name, color, description })
  } catch (error) {
    if (error.status !== 422) throw error // 422 = すでにある
  }
}

/**
 * 取得・配置の結果から、通知の内容を決める。
 *
 * ジョブの結果が cancelled になるのは、人が実行を止めたときだけではない。ジョブの制限時間（timeout-minutes）を
 * 超えたときや、順番待ちの配置が後続に置き換えられたときも cancelled になる。
 * 人が実行を止めたときは、通知のジョブ自体が動かない（ワークフロー側の `if: !cancelled()`）。
 * だからここに届く cancelled は「終わらなかった」こととして知らせる。
 *
 * @returns {{ action: 'recovered' } | { action: 'alert', body: string }}
 */
function decideAlert({ scrapeResult, deployResult, exitCode, report, runUrl }) {
  const scrapeFailed = scrapeResult !== 'success'
  const degraded = !scrapeFailed && exitCode !== '0'
  // 取得ジョブが失敗すると、配置ジョブは実行されない（skipped）。それは配置の失敗として数えない
  const deployFailed = !scrapeFailed && deployResult !== 'success'
  if (!scrapeFailed && !degraded && !deployFailed) return { action: 'recovered' }

  const lines = []
  if (scrapeFailed) {
    lines.push(
      scrapeResult === 'cancelled'
        ? '取得ジョブが制限時間内に終わらず、イベント情報を更新できませんでした。サイトは前回のデータのままです。'
        : '取得ジョブが失敗し、イベント情報を更新できませんでした。サイトは前回のデータのままです。'
    )
  }
  if (degraded) {
    lines.push(
      'イベント情報またはバス時刻表の自動取得で、失敗または確認が必要な項目が出ています。',
      '取得できなかったものは、前回のデータを表示し続けています。',
      'サイト上では、施設のイベント情報は画面上部に、バス時刻表は更新が30時間を超えて止まると時刻表の上に、その旨が出ます。'
    )
  }
  if (deployFailed) {
    lines.push(
      deployResult === 'cancelled'
        ? '配置ジョブが終わりませんでした（制限時間を超えたか、後から始まった配置に置き換えられました）。データは更新済みですが、サイトに反映されていない可能性があります。'
        : '配置ジョブが失敗しました。データは更新済みですが、サイトには反映されていません。'
    )
  }
  if (report) lines.push('', report)
  lines.push('', `実行ログ: ${runUrl}`, '', '対応手順は `docs/OPERATIONS.md` を参照。復旧すると、この Issue は自動で閉じられます。')
  return { action: 'alert', body: lines.join('\n') }
}

const runUrlOf = (context) => `${context.serverUrl}/${context.repo.owner}/${context.repo.repo}/actions/runs/${context.runId}`

const labelNamesOf = (issue) => (issue.labels ?? []).map((label) => (typeof label === 'string' ? label : label.name))

/** そのラベルの付いた、開いている Issue（API はプルリクエストも返すので除く）。 */
async function listOpenIssues(github, repo, label) {
  const { data } = await github.rest.issues.listForRepo({ ...repo, state: 'open', labels: label, per_page: 100 })
  return data.filter((entry) => !entry.pull_request)
}

const closeIssue = (github, repo, number) =>
  github.rest.issues.update({ ...repo, issue_number: number, state: 'closed', state_reason: 'completed' })

/**
 * 問題があれば Issue を作る（すでに開いていれば本文を書き換える）。復旧していれば閉じる。
 *
 * 対象は「同じラベル・同じ題名」の Issue に限る。動作確認用の Issue（題名が違う）を、本物の通知と取り違えない。
 *
 * @returns {Promise<{ action: string, body?: string, issueNumber: number | null, created: boolean, labels: string[], closed: number[] }>}
 */
async function syncAlertIssue({ github, context, results, title = ALERT_TITLE, preface = '', warn = () => {} }) {
  const runUrl = runUrlOf(context)
  const decision = decideAlert({ ...results, runUrl })
  const outcome = { ...decision, issueNumber: null, created: false, labels: [], closed: [] }

  try {
    await ensureLabel(github, context.repo, ALERT_LABEL_SPEC)
  } catch (error) {
    // ラベルを用意できなくても、通知そのものは試みる（ラベルがすでにあれば、このあとの作成は通る）
    warn(`ラベル ${ALERT_LABEL} を用意できませんでした: ${error.message}`)
  }
  const open = (await listOpenIssues(github, context.repo, ALERT_LABEL)).filter((issue) => issue.title === title)

  if (decision.action === 'alert') {
    const body = preface ? `${preface}\n\n${decision.body}` : decision.body
    const current = open[0]
    if (current) {
      // 実行のたびにコメントを増やさず、本文を最新の状況に書き換える
      await github.rest.issues.update({ ...context.repo, issue_number: current.number, body })
      outcome.issueNumber = current.number
    } else {
      const { data: issue } = await github.rest.issues.create({ ...context.repo, title, body, labels: [ALERT_LABEL] })
      outcome.issueNumber = issue.number
      outcome.created = true
      outcome.labels = labelNamesOf(issue)
    }
    return outcome
  }

  for (const issue of open) {
    await github.rest.issues.createComment({
      ...context.repo,
      issue_number: issue.number,
      body: `全施設の取得と配置が正常に戻りました。\n\n実行ログ: ${runUrl}`,
    })
    await closeIssue(github, context.repo, issue.number)
    outcome.closed.push(issue.number)
  }
  return outcome
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * 作った Issue が、ラベルでの検索に出てくるまで待つ。何回目の検索で見つかったかを返す（見つからなければ null）。
 * GitHub 側の反映には数秒かかることがある（作成の1秒後に検索すると、まだ出てこない）。
 */
async function waitUntilListed(github, repo, label, number, { attempts = 6, intervalMs = 5000, wait = sleep } = {}) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const open = await listOpenIssues(github, repo, label)
    if (open.some((entry) => entry.number === number)) return attempt
    if (attempt < attempts) await wait(intervalMs)
  }
  return null
}

const TEST_PREFACE = '**これは通知の動作確認（テスト）です。対応は不要で、このあと自動で閉じます。**'
const TEST_PROBLEM = {
  scrapeResult: 'success',
  deployResult: 'success',
  exitCode: '2',
  report: '（動作確認のための仮の報告です。実際の取得結果ではありません）',
}
const TEST_HEALTHY = { scrapeResult: 'success', deployResult: 'success', exitCode: '0', report: '' }

/** 動作確認用の Issue を、開いたまま残さない（`number` は、ラベルでの検索にまだ出てこなくても閉じる）。 */
async function closeTestIssues(github, repo, number = null) {
  const open = (await listOpenIssues(github, repo, ALERT_LABEL)).filter((issue) => issue.title === TEST_TITLE)
  const numbers = new Set(open.map((issue) => issue.number))
  if (number !== null) numbers.add(number)
  for (const target of numbers) await closeIssue(github, repo, target)
}

/**
 * 通知の経路が実際に動くことを確かめる（手動実行で test_alert を選んだときだけ）。
 *
 * 本番の通知と同じ処理（`syncAlertIssue`）を、題名だけ変えて3回通す:
 * 問題あり（Issue を作る）→ 続けて問題あり（同じ Issue を書き換える）→ 復旧（コメントして閉じる）。
 *
 * @returns {Promise<{ number: number, attempts: number }>} 作った Issue の番号と、ラベル検索で見つかるまでの回数
 */
async function testAlertChannel({ github, context, wait, warn }) {
  const shared = { github, context, title: TEST_TITLE, preface: TEST_PREFACE, warn }

  // 前回の動作確認が途中で止まって Issue が残っていたら、先に閉じる（「新しく作る」ところから確かめるため）
  await closeTestIssues(github, context.repo)

  let number = null
  let closed = false
  try {
    const first = await syncAlertIssue({ ...shared, results: TEST_PROBLEM })
    number = first.issueNumber
    if (!first.created) throw new Error('動作確認用の Issue が作られませんでした')
    if (!first.labels.includes(ALERT_LABEL)) throw new Error(`作成した Issue #${number} に、ラベル ${ALERT_LABEL} が付いていません`)

    // 次の実行は、ラベルでの検索で前回の Issue を見つける。検索に出てくることを確かめる
    const attempts = await waitUntilListed(github, context.repo, ALERT_LABEL, number, { wait })
    if (attempts === null) throw new Error(`作成した Issue #${number} を、ラベル ${ALERT_LABEL} で見つけられません`)

    const second = await syncAlertIssue({ ...shared, results: TEST_PROBLEM })
    if (second.created || second.issueNumber !== number) {
      throw new Error(`2回目の通知が、同じ Issue #${number} の書き換えになりませんでした`)
    }

    const third = await syncAlertIssue({ ...shared, results: TEST_HEALTHY })
    if (!third.closed.includes(number)) throw new Error(`復旧の通知で、Issue #${number} が閉じられませんでした`)
    closed = true
    return { number, attempts }
  } finally {
    // 途中で失敗しても、動作確認用の Issue を開いたままにしない
    if (!closed) await closeTestIssues(github, context.repo, number)
  }
}

/**
 * 交通タブの手入力データ（会場への行き方）を見直すための Issue の内容。
 * バス時刻表は公式データから自動で作るので、見直しの対象ではない。
 */
function buildTransportReminder(now) {
  // 実行環境は UTC なので、9時間ずらして日本時間の年・月を読む
  const tokyo = new Date(now.getTime() + 9 * 60 * 60 * 1000)
  const year = tokyo.getUTCFullYear()
  const month = tokyo.getUTCMonth() + 1
  return {
    title: `🚏 [定期] ${year}年${month}月の「会場への行き方」の確認`,
    body: [
      '## 交通タブ「会場への行き方」の確認',
      '',
      'この Issue は GitHub Actions が自動で作成しました。',
      '「会場への行き方」（最寄り駅・停留所と徒歩分数）は手入力のため、自動では更新されません。',
      '各会場の公式アクセス案内と照らし合わせてください。',
      '',
      '- ファイル: `packages/web/src/data/access.ts`',
      '- 確認先: ファイル内の、会場ごとの `sourceUrl`（公式アクセス案内）',
      '',
      '## 手順',
      '',
      '1. 公式の内容と違っていれば直す（公式に書かれていない分数や停留所を、推測で足さない）',
      '2. `ACCESS_CHECKED_ON` を確認した日にする（内容が変わっていなくても更新する）',
      '3. `pnpm --filter web test` が通ることを確認して commit & push',
      '4. この Issue を閉じる',
      '',
      'バス時刻表は、都バスの公式オープンデータから毎日自動で作り直しているので、確認は不要です。',
      '電車・BRT の時刻表はサイトに持っていません（各社の公式サイトに案内しています）。',
    ].join('\n'),
  }
}

/** 見直しの Issue を作る。同じ題名の Issue が開いていれば、重ねて作らない。 */
async function createTransportReminder({ github, context, now = new Date() }) {
  const reminder = buildTransportReminder(now)
  await ensureLabel(github, context.repo, {
    name: REMINDER_LABEL,
    color: 'fbca04',
    description: '定期的な見直し',
  })
  const open = await listOpenIssues(github, context.repo, REMINDER_LABEL)
  const existing = open.find((issue) => issue.title === reminder.title)
  if (existing) return existing.number
  const { data: issue } = await github.rest.issues.create({ ...context.repo, ...reminder, labels: [REMINDER_LABEL] })
  return issue.number
}

module.exports = {
  ALERT_LABEL,
  ALERT_TITLE,
  REMINDER_LABEL,
  TEST_TITLE,
  buildTransportReminder,
  createTransportReminder,
  decideAlert,
  ensureLabel,
  syncAlertIssue,
  testAlertChannel,
}
