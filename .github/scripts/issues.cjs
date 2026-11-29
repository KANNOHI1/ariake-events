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
 * @returns {{ action: 'skip' } | { action: 'recovered' } | { action: 'alert', body: string }}
 */
function decideAlert({ scrapeResult, deployResult, exitCode, report, runUrl }) {
  // 手動で止めた実行（cancelled）は、問題とも復旧とも扱わない
  if (scrapeResult === 'cancelled' || deployResult === 'cancelled') return { action: 'skip' }

  const scrapeFailed = scrapeResult !== 'success'
  const degraded = !scrapeFailed && exitCode !== '0'
  const deployFailed = !scrapeFailed && deployResult !== 'success'
  if (!scrapeFailed && !degraded && !deployFailed) return { action: 'recovered' }

  const lines = []
  if (scrapeFailed) {
    lines.push('取得ジョブが失敗し、イベント情報を更新できませんでした。サイトは前回のデータのままです。')
  }
  if (degraded) {
    lines.push(
      'イベント情報の自動取得で、失敗または確認が必要な項目が出ています。',
      '取得できなかった施設は前回のデータを表示し続けています（サイト上にもその旨が出ます）。'
    )
  }
  if (deployFailed) {
    lines.push('配置ジョブが失敗しました。データは更新済みですが、サイトには反映されていません。')
  }
  if (report) lines.push('', report)
  lines.push('', `実行ログ: ${runUrl}`, '', '対応手順は `docs/OPERATIONS.md` を参照。復旧すると、この Issue は自動で閉じられます。')
  return { action: 'alert', body: lines.join('\n') }
}

const runUrlOf = (context) => `${context.serverUrl}/${context.repo.owner}/${context.repo.repo}/actions/runs/${context.runId}`

/** そのラベルの付いた、開いている Issue（API はプルリクエストも返すので除く）。 */
async function listOpenIssues(github, repo, label) {
  const { data } = await github.rest.issues.listForRepo({ ...repo, state: 'open', labels: label, per_page: 100 })
  return data.filter((entry) => !entry.pull_request)
}

/** 問題があれば Issue を作る（すでに開いていれば本文を書き換える）。復旧していれば閉じる。 */
async function syncAlertIssue({ github, context, results }) {
  const runUrl = runUrlOf(context)
  const decision = decideAlert({ ...results, runUrl })
  if (decision.action === 'skip') return decision

  await ensureLabel(github, context.repo, {
    name: ALERT_LABEL,
    color: 'b60205',
    description: 'イベント情報の自動更新の異常（自動で作成・クローズされる）',
  })
  const open = await listOpenIssues(github, context.repo, ALERT_LABEL)

  if (decision.action === 'alert') {
    const current = open[0]
    if (current) {
      // 実行のたびにコメントを増やさず、本文を最新の状況に書き換える
      await github.rest.issues.update({ ...context.repo, issue_number: current.number, body: decision.body })
    } else {
      await github.rest.issues.create({ ...context.repo, title: ALERT_TITLE, body: decision.body, labels: [ALERT_LABEL] })
    }
    return decision
  }

  for (const issue of open) {
    await github.rest.issues.createComment({
      ...context.repo,
      issue_number: issue.number,
      body: `全施設の取得と配置が正常に戻りました。\n\n実行ログ: ${runUrl}`,
    })
    await github.rest.issues.update({ ...context.repo, issue_number: issue.number, state: 'closed', state_reason: 'completed' })
  }
  return decision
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

/**
 * 通知の経路が実際に動くことを確かめる（手動実行で test_alert を選んだときだけ）。
 * 本番の通知と同じ権限・同じ呼び出し（ラベル作成 → Issue 作成 → ラベルで検索 → 更新 → コメント → クローズ）を通す。
 * テスト用の Issue は、作ってすぐ閉じる。
 * @returns {Promise<{ number: number, attempts: number }>} 作った Issue の番号と、ラベル検索で見つかるまでの回数
 */
async function testAlertChannel({ github, context, wait }) {
  const runUrl = runUrlOf(context)
  await ensureLabel(github, context.repo, {
    name: ALERT_LABEL,
    color: 'b60205',
    description: 'イベント情報の自動更新の異常（自動で作成・クローズされる）',
  })
  const { data: issue } = await github.rest.issues.create({
    ...context.repo,
    title: TEST_TITLE,
    body: `通知の動作確認のために作成した Issue です。対応は不要で、このあと自動で閉じます。\n\n実行ログ: ${runUrl}`,
    labels: [ALERT_LABEL],
  })
  let attempts = null
  try {
    const labelled = (issue.labels ?? []).some((label) => (typeof label === 'string' ? label : label.name) === ALERT_LABEL)
    if (!labelled) throw new Error(`作成した Issue #${issue.number} に、ラベル ${ALERT_LABEL} が付いていません`)
    attempts = await waitUntilListed(github, context.repo, ALERT_LABEL, issue.number, { wait })
    if (attempts === null) {
      throw new Error(`作成した Issue #${issue.number} を、ラベル ${ALERT_LABEL} で見つけられません`)
    }
    await github.rest.issues.update({
      ...context.repo,
      issue_number: issue.number,
      body: `通知の動作確認のために作成した Issue です。対応は不要です。\n\n作成・ラベルでの検索・本文の更新を確認しました。\n\n実行ログ: ${runUrl}`,
    })
    await github.rest.issues.createComment({
      ...context.repo,
      issue_number: issue.number,
      body: '通知の経路（作成・検索・更新・コメント・クローズ）が動くことを確認しました。この Issue を閉じます。',
    })
  } finally {
    // 途中で失敗しても、テスト用の Issue を開いたままにしない（本物の通知と取り違えるため）
    await github.rest.issues.update({ ...context.repo, issue_number: issue.number, state: 'closed', state_reason: 'completed' })
  }
  return { number: issue.number, attempts }
}

/** 交通タブの手入力データを見直すための Issue の内容。 */
function buildTransportReminder(now) {
  // 実行環境は UTC なので、9時間ずらして日本時間の年・月を読む
  const tokyo = new Date(now.getTime() + 9 * 60 * 60 * 1000)
  const year = tokyo.getUTCFullYear()
  const month = tokyo.getUTCMonth() + 1
  return {
    title: `🚌 [定期] ${year}年${month}月の交通データ確認（バス時刻表・会場への行き方）`,
    body: [
      '## 交通タブのデータ確認',
      '',
      'この Issue は GitHub Actions が自動で作成しました。',
      '交通タブのデータは手入力のため、自動では更新されません。次の2つを公式の情報と照らし合わせてください。',
      '',
      '| 対象 | ファイル | 確認先 |',
      '|---|---|---|',
      '| バス時刻表（都バス） | `packages/web/src/data/busTimetable.ts` | https://tobus.jp/blsys/navi |',
      '| 会場への行き方 | `packages/web/src/data/access.ts` | 各会場の公式アクセス案内（ファイル内の `sourceUrl`） |',
      '',
      '## 手順',
      '',
      '1. 公式の内容と違っていれば直す（推測で足さない。ほかの停留所の時刻を流用しない）',
      '2. 日付を更新する（`BUS_TIMETABLE_REVISED_ON` はダイヤの改正日、`ACCESS_CHECKED_ON` は確認した日）',
      '3. `pnpm --filter web test` が通ることを確認して commit & push',
      '4. この Issue を閉じる',
      '',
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
