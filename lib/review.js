(() => {
  'use strict'
  const el = id => document.getElementById(id)
  const en = new URLSearchParams(location.search).get('lang') === 'en'
  const t = (zh, english) => en ? english : zh
  const labels = {
    useful: t('有用', 'Useful'), irrelevant: t('没用', 'Irrelevant'),
    wrong: t('记错了', 'Wrong'), missed: t('漏召回', 'Missed'), clear: t('撤销', 'Undo'),
  }
  const stages = {
    ready: t('本地语义就绪', 'Local encoder ready'), loading: t('加载语义模型…', 'Loading model…'),
    disabled: t('语义已关闭', 'Semantics off'), missing: t('语义未安装', 'No encoder'),
    error: t('语义加载失败', 'Model unavailable'),
  }
  const sourceNames = { '对话反馈': 'Dialogue', '二次检索': 'Retry', '相关偏好': 'Preference', '旧事实': 'Past fact', '当前事实': 'Current fact', '关键词': 'Terms', '同义词': 'Synonyms', '语义': 'Semantic', '反馈': 'Feedback', '钉住': 'Pinned' }
  const names = {
    personal: t('我的问题', 'My questions'),
  }
  if (en) {
    document.documentElement.lang = 'en'
    document.title = 'Xujie · Recall feedback'
    const words = {
      mode: 'Hybrid recall', model: 'Checking…', install: 'Install local model', refresh: 'Refresh',
      navAuto: 'Overview', navReview: 'Details', navLabels: 'Votes', navEval: 'Evaluate',
      activityTitle: 'Recent adjustments', summaryTitle: 'Recall overview', inspect: 'Review results →',
      logLabel: 'Recent prompt deliveries', clear: 'Clear recent', tryLabel: 'Try a question',
      sessionLabel: 'Session', run: 'Preview', missingTitle: 'Missing something? Find it in this session',
      search: 'Find', personal: 'My feedback',
    }
    for (const [key, text] of Object.entries(words)) el(key).textContent = text
    el('query').placeholder = 'Ask in different words'
    el('session').placeholder = 'Most recent'
    el('term').placeholder = 'Text or ID'
  }
  el('query').setAttribute('aria-label', el('tryLabel').textContent)
  el('term').setAttribute('aria-label', el('term').placeholder)
  el('help').textContent = t(
    '“有用”和补选的记忆会优先出现。“没用”只对相近问题生效。“记错了”暂停这条事件在本会话的召回，直到改正摘要或撤销。没有打分的记忆保持原样。',
    'Useful and missed items get a boost. Irrelevant hides an event for similar questions. Wrong blocks this event across the session until its summary is corrected or the vote is undone. Silence is neutral.')
  el('evalIntro').textContent = t(
    '同一批问题分别使用原版和混合检索，比较目标事件的排名。个人评测会暂时排除当前问题的全部反馈。只用本机已有的确认和纠正。',
    'Compare the original and hybrid rankers on the same questions. Personal evaluation holds out each question’s votes. Only your local feedback is used.')
  el('labelHelp').textContent = t(
    '这里保存你主动做过的标记。撤销会立即取消它的影响。记错的内容可在星图详情里编辑摘要。',
    'Explicit votes only. Undo removes the vote. Correct a summary in the board’s event inspector.')
  function node(tag, text, cls) {
    const n = document.createElement(tag)
    if (text != null) n.textContent = String(text)
    if (cls) n.className = cls
    return n
  }
  const row = (...children) => {
    const n = node('div', null, 'row')
    n.append(...children)
    return n
  }
  function button(text, fn, cls) {
    const b = node('button', text, cls)
    b.type = 'button'
    b.addEventListener('click', () => work(fn))
    return b
  }
  function message(text = '', error = false) {
    el('status').textContent = text
    el('status').classList.toggle('error', error)
  }
  let busy = false
  async function work(fn, pending = '') {
    if (busy) return
    busy = true
    message(pending)
    const elements = document.querySelectorAll('button:not([data-page]),input,select')
    for (const n of elements) n.disabled = true
    try { await fn() }
    catch (error) { message(error.message, true) }
    finally {
      for (const n of elements) n.disabled = false
      busy = false
    }
  }
  async function admin(action, params = {}) {
    const response = await fetch('/api/hippo.admin', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action, params }), cache: 'no-store',
    })
    const data = await response.json()
    if (!response.ok || !data?.ok) throw new Error(data?.error || t('操作失败，请检查内核状态。', 'Check kernel status and retry.'))
    return data
  }
  let data = { recent: [], labels: [], options: {} }
  let current
  let timer
  function showMode() {
    const { semantic, options } = data
    el('mode').textContent = options.hybrid ? t('混合检索', 'Hybrid recall') : t('原版检索', 'Original recall')
    el('model').textContent = stages[semantic] || semantic
    if (data.indexing && semantic === 'ready') el('model').textContent += t(' · 后台建索引', ' · Indexing')
    if (data.cacheError && semantic === 'ready') el('model').textContent += t(' · 按需计算', ' · On demand')
    el('model').classList.toggle('warn', semantic !== 'ready')
    el('install').hidden = !['missing', 'error'].includes(semantic)
    el('tip').textContent = !options.hybrid
      ? t('反馈已保存。请在检索设置中开启混合检索，使反馈参与排序。', 'Enable hybrid recall in settings to apply stored feedback.')
      : semantic === 'ready'
        ? t('用字词、同义词和本地语义匹配旧事，再结合你的反馈排序。', 'Terms, synonyms and local embeddings, ranked with your feedback.')
        : t('正在用字词、同义词和反馈排序。安装并开启本地模型可匹配更多改写。', 'Using terms, synonyms and feedback. Enable a local model to find more paraphrases.')
    el('privacy').textContent = (options.history
      ? t('最近 100 次召回保存在本地，每个问题最多 384 字。', 'The last 100 questions are stored locally, up to 384 characters each. ')
      : t('最近记录已暂停。', 'History is paused. ')) +
      t('展示提示词中检索到的事件及其当前摘要。清空记录会保留反馈信号和记忆，模拟不会写入历史。', 'Only retrieval-block events are tracked. Summaries reflect edits. Clearing history keeps explicit votes. Previews are not logged.')
    clearTimeout(timer)
    if (semantic === 'loading' || data.indexing) timer = setTimeout(async () => {
      try {
        const s = await admin('retrieval_status')
        data.semantic = s.semantic
        data.indexing = s.indexing
        data.cacheError = s.cacheError
        showMode()
      } catch { /* A manual refresh will reconnect after a restart. */ }
    }, 1300)
  }
  function page(name) {
    for (const b of document.querySelectorAll('[data-page]')) {
      el(b.dataset.page).hidden = b.dataset.page !== name
      b.setAttribute('aria-current', String(b.dataset.page === name))
    }
  }
  for (const b of document.querySelectorAll('[data-page]')) b.onclick = () => page(b.dataset.page)

  const normalize = q => q.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  const matchVote = (event, context) => data.labels.find(v =>
    v.session === context.session && v.id === event.id && normalize(v.query) === normalize(context.query))
  function renderCurrent() {
    const events = el('events')
    events.replaceChildren()
    el('missed').open = false
    el('missed').hidden = !current
    el('matches').replaceChildren()
    el('term').value = ''
    el('count').textContent = ''
    if (!current) {
      el('context').textContent = ''
      events.append(node('p', t('还没有可评的召回。输入一个问题，试试能否找到你记得的那件事。', 'No recalls yet. Ask about a past event to try a preview.'), 'empty'))
      return
    }
    const trial = !current.created
    const items = current.items
    el('context').textContent = (trial ? t('模拟 · ', 'Preview · ') : t('实际装配 · ', 'Prompt · ')) + current.session
    el('count').textContent = trial
      ? t('候选 ' + current.candidates + ' · 装入 ' + items.filter(x => x.included).length + ' · ', 'Candidates ' + current.candidates + ' · Included ' + items.filter(x => x.included).length + ' · ') + current.elapsedMs + ' ms'
      : new Date(current.created).toLocaleString() + ' · ' + items.length + t(' 条', ' events')
    if (!items.length) events.append(node('p', t('没有可显示的检索事件。可以从下方补选遗漏的记忆。', 'No visible retrieval events. You can add a missed one below.'), 'empty'))
    for (const [i, it] of items.entries()) {
      const card = node('article')
      const title = row(node('span', (i + 1) + '  /  #' + it.id, 'order'))
      for (const src of it.sources || []) title.append(node('span', en ? sourceNames[src] || src : src, 'tag'))
      if (it.included === false) title.append(node('small', t('未装入', 'Not included'), 'warn'))
      if (it.score != null) title.append(node('small', t('得分 ', 'Score ') + Number(it.score).toFixed(3)))
      if (it.semantic != null) title.append(node('small', t('相似度 ', 'Similarity ') + it.semantic))
      const choices = row()
      const vote = matchVote(it, current)
      for (const key of ['useful', 'irrelevant', 'wrong']) {
        const selected = vote?.label === key
        const btn = button(labels[key], () => cast({ ...current, id: it.id }, selected ? 'clear' : key), key === 'wrong' ? 'danger' : '')
        btn.setAttribute('aria-pressed', String(selected))
        btn.dataset.vote = key
        choices.append(btn)
      }
      if (vote) choices.append(button(labels.clear, () => cast(vote, 'clear'), 'flat'))
      card.append(title, node('p', it.summary, 'body'), choices)
      events.append(card)
    }
  }
  function select(context) {
    current = context
    el('feedbackInfo').textContent = ''
    el('query').value = current?.query || ''
    el('session').value = current?.session || ''
    el('recent').value = current?.created ? String(data.recent.indexOf(context)) : ''
    renderCurrent()
  }
  el('inspect').onclick = () => page('review')
  function overview() {
    const s = data.statistics || {}
    const enabled = data.options.automatic && data.options.hybrid
    el('window').textContent = t('最近 ' + s.turns + ' 轮 · 本地统计', 'Last ' + s.turns + ' turns · Local')
    const stats = el('stats')
    stats.replaceChildren()
    for (const [title, count] of [
      [t('未带记忆的轮次', 'Empty prompts'), s.empty || 0],
      [t('每轮记忆 Token 估算', 'Est. tokens / turn'), s.turns ? Math.round(s.tokens / s.turns) : '—'],
      [t('自动再查', 'Retries'), s.retries || 0],
      [t('识别到明确纠正', 'Corrections'), s.corrections || 0],
    ]) {
      const card = node('div', null, 'stat')
      card.append(node('strong', count), node('span', title))
      stats.append(card)
    }
    const cap = data.options.prompt_tokens
    el('autoHelp').textContent = (data.options.economy
      ? t('省钱模式已开启，记忆抽取不请求付费模型，每轮最多 3 条、约 ' + cap + ' 个记忆 Token。', 'Local mode. No paid extraction. Up to three notes and roughly ' + cap + ' tokens per prompt. ')
      : t('完整模式已开启，模型抽取可能产生费用。', 'Full mode. Extraction may incur charges. ')) +
      (enabled && data.options.history
        ? t('直接聊天即可。系统会结合追问、确认和纠正自动调整。回答出现相同细节只算可能复用。', 'No training required. Follow-ups, confirmations and corrections adjust recall. Shared details suggest possible reuse only.')
        : t('自动对话反馈已暂停。', 'Automatic feedback is paused.'))
    const replay = data.autoEvaluation
    const check = el('selfCheck')
    check.hidden = !data.evaluating && !replay
    if (data.evaluating) check.textContent = t('后台正在用最近的确认和纠正复测…', 'Replaying recent feedback locally…')
    else if (replay?.error) check.textContent = t('自动复测未完成，仍可正常使用记忆。', 'Automatic replay unavailable. Recall remains active.')
    else if (replay) {
      const r = replay.groups.personal
      const negative = replay.rejected
      const entries = []
      if (r) entries.push(t('目标进入前三条 ', 'Target in top 3 ') + rate(r.v2.top3, r.v2.n))
      if (negative.n) entries.push(t('被否定的条目重现 ', 'Rejected in top 3 ') + rate(negative.v2, negative.n))
      check.hidden = !entries.length
      check.textContent = t('自动复测（最多 8 题，暂时排除同题反馈）', 'Automatic holdout (up to 8 questions) ') + entries.join(' · ')
    }
    const list = el('activity')
    list.replaceChildren()
    const reason = {
      confirmed: t('对话中已确认', 'Confirmed in conversation'),
      corrected: t('根据明确纠正更新', 'Corrected in conversation'),
      retry: t('换一条线索', 'Alternate result requested'),
    }
    for (const entry of data.automatic || []) {
      const card = node('article')
      const label = reason[entry.decision] || (entry.reused
        ? t('可能复用 ' + entry.reused + ' 次', 'Possible reuse ×' + entry.reused)
        : t('多次未见复用', 'No reuse seen repeatedly'))
      const line = row(node('span', label, 'tag'), node('small', entry.session + ' · #' + entry.id))
      line.append(button(t('撤销排序调整', 'Undo ranking signal'), async () => {
        await admin('feedback_undo_auto', { session: entry.session, id: entry.id, query: entry.query })
        await refresh({ preserve: true })
        message(t('已撤销排序信号。记忆原文和后续陈述仍保留。', 'Signal removed. Original notes and subsequent statements are kept.'))
      }, 'flat'))
      card.append(line, node('h2', entry.query), node('p', entry.summary))
      if (entry.updatedText) card.append(node('p', '→ ' + entry.updatedText, 'tag'))
      list.append(card)
    }
    if (!list.childElementCount) list.append(node('p', t('还没有自动调整。正常聊天就好，无需打分。', 'No adjustments yet. Just chat as usual.'), 'empty'))
  }
  function renderLabels() {
    el('navLabels').textContent = t('反馈记录', 'Feedback') + (data.labels.length ? ' ' + data.labels.length : '')
    const rows = el('votes')
    rows.replaceChildren()
    if (!data.labels.length) rows.append(node('p', t('还没有标记。', 'No votes yet.'), 'empty'))
    for (const v of data.labels) {
      const card = node('article')
      const tag = node('span', labels[v.label], v.label === 'wrong' ? 'warn' : 'tag')
      card.append(row(tag, node('small', v.session + ' · #' + v.id)), node('h2', v.query),
        node('p', v.summary), row(button(labels.clear, () => cast(v, 'clear')),
          button(t('重新模拟', 'Preview again'), async () => { await preview(v); page('review') }, 'flat')))
      rows.append(card)
    }
  }
  async function refresh({ clearHistory = false, preserve = false } = {}) {
    data = await admin('feedback_get', { clearHistory })
    showMode()
    overview()
    renderLabels()
    el('log').hidden = !data.recent.length
    el('recent').replaceChildren(new Option(t('选择历史问题…', 'Choose a past question…'), ''))
    for (const [i, r] of data.recent.entries()) {
      el('recent').append(new Option(r.query + '  ·  ' + r.session, String(i)))
    }
    el('sessions').replaceChildren(...(data.sessions || []).map(s => new Option(s, s)))
    if (preserve && current) {
      if (current.created) current = data.recent.find(r => r.created === current.created && r.session === current.session && r.query === current.query)
      if (current) { select(current); return }
    }
    select(data.recent[0])
  }
  async function preview(v) {
    const result = await admin('recall_test', { query: v.query, session: v.session })
    select(result)
    return result
  }
  async function cast(v, label) {
    const params = { query: v.query, session: v.session, id: v.id }
    const position = result => {
      const i = result.items.findIndex(item => item.id === v.id && item.included !== false)
      return i >= 0 ? t('第 ' + (i + 1) + ' 条', 'Rank ' + (i + 1)) : t('未装入', 'Not included')
    }
    const before = await admin('recall_test', params)
    await admin('feedback_set', { ...params, label })
    el('report').replaceChildren()
    await refresh({ preserve: true })
    const after = await admin('recall_test', params)
    if (!current?.created && current?.session === v.session && current?.query === v.query) select(after)
    const info = '#' + v.id + ' · ' + labels[label] + t(' · 同题复测 ', ' · Same question ') + position(before) + ' → ' + position(after)
    el('feedbackInfo').textContent = info
    message(el('review').hidden ? info : '')
  }
  function onSubmit(id, handler) {
    el(id).onsubmit = event => { event.preventDefault(); work(handler) }
  }
  onSubmit('try', () => preview({ query: el('query').value.trim(), session: el('session').value.trim() }))
  onSubmit('find', async () => {
    if (!current) return
    const result = await admin('feedback_find', { session: current.session, term: el('term').value })
    const matches = el('matches')
    matches.replaceChildren()
    const shown = new Set(current.items.filter(it => it.included !== false).map(it => it.id))
    for (const it of result.items) {
      if (shown.has(it.id)) continue
      const line = node('div', null, 'line')
      line.append(node('p', '#' + it.id + ' · ' + it.summary),
        button(t('标记漏召回', 'Mark missed'), () => cast({ ...current, id: it.id }, 'missed')))
      matches.append(line)
    }
    if (!matches.childElementCount) matches.append(node('p', t('未找到其他有效记忆。试试不同的词或编号。', 'No other visible events. Try a different term or ID.'), 'muted'))
  })
  el('recent').onchange = () => select(el('recent').value === '' ? undefined : data.recent[Number(el('recent').value)])
  el('clear').onclick = () => {
    if (confirm(t('清空所有会话的最近召回记录？手动反馈与原始记忆将保留。', 'Clear recent recalls for all sessions? Votes and memories will remain.'))) {
      work(async () => { await refresh({ clearHistory: true }); message(t('记录已清空', 'History cleared')) })
    }
  }
  el('refresh').onclick = () => work(() => refresh())
  el('install').onclick = () => {
    if (!confirm(t(
      '从 Hugging Face 下载 BGE 中文量化模型（约 24 MB）并从 PyPI 安装推理依赖，完成后重启记忆内核。检索在本机运行，不会上传记忆。继续吗？',
      'Download the BGE Chinese model (~24 MB) from Hugging Face and dependencies from PyPI, then restart the memory kernel? Memories stay local.'))) return
    work(async () => {
      await admin('install_semantic')
      await refresh({ preserve: true })
      message(t('语义组件已安装。', 'Model installed.'))
    }, t('正在下载并校验语义组件，可能需要几分钟…', 'Downloading and verifying components. This may take a few minutes…'))
  }

  function tableRow(columns, heading = false) {
    const tr = node('tr')
    for (const text of columns) tr.append(node(heading ? 'th' : 'td', text))
    return tr
  }
  function rate(n, total) { return total ? n + '/' + total : '—' }
  async function evaluate() {
    el('report').replaceChildren()
    const result = await admin('evaluate_personal')
    message()
    const report = el('report')
    report.append(node('h2', el('personal').textContent + ' · ' + (stages[result.semantic] || '') + ' · ' + result.ms + ' ms'))
    const groups = Object.entries(result.groups)
    if (groups.length) {
      const table = node('table')
      const wrap = node('div', null, 'table')
      table.append(tableRow([t('题组', 'Group'), 'Top 1', 'Top 3', 'MRR', t('误召回', 'False hits')], true))
      for (const [group, methods] of groups) {
        for (const key of ['v1', 'v2']) {
          const r = methods[key]
          const tr = tableRow([(names[group] || group) + ' ' + key, rate(r.top1, r.n), rate(r.top3, r.n),
            r.mrr == null ? '—' : r.mrr.toFixed(3), rate(r.falseHits, r.negative)])
          tr.className = key
          table.append(tr)
        }
      }
      wrap.append(table)
      report.append(wrap)
      report.append(node('p', t(
        'Top 1 / 3 表示目标出现在前一条或前三条的问题数。MRR 是首个正确结果的平均倒数排名，越高越好。误召回表示无答案时仍返回事件的问题数，越低越好。',
        'Top 1 / 3 count questions with a target in those positions. Higher mean reciprocal rank (MRR) is better. False hits count unanswered questions returning events. Lower is better.'), 'muted'))
    }
    if (result.rejected?.n) {
      const r = result.rejected
      report.append(node('p', t('标为没用或错误的记忆再次进入前三条（越少越好）', 'Previously rejected pairs in the top 3 (lower is better)') +
        '  v1 ' + rate(r.v1, r.n) + ' → v2 ' + rate(r.v2, r.n)))
    }
    if (!groups.length && !result.rejected?.n) {
      report.append(node('p', t('还没有可验证的个人样本。确认和纠正会在对话中自然积累，有依据后才会显示分数。', 'No verified feedback yet. Scores appear after confirmations or corrections.'), 'empty'))
      return
    }
    const note = {
      personal: t('最多复测最近 50 个问题。使用对话中确认、明确纠正和手动标记过的事件，排除同题反馈。', 'Up to 50 recent questions. Only confirmed, corrected or rated events are scored. Same-question votes are held out.'),
    }
    report.append(node('p', note.personal, 'muted'))
    if (result.failures?.length) {
      const failures = node('details')
      failures.append(node('summary', t('查看 v2 漏召回与误召回', 'Inspect missed and false hits') + ' · ' + result.failures.length))
      for (const f of result.failures) {
        const line = node('article')
        line.append(node('p', f.query),
          node('small', t('期望 ', 'Target ') + (f.expected.map(i => '#' + i).join(', ') || '—') +
            t('　前三条 ', '  Top 3 ') + (f.top.map(i => '#' + i).join(', ') || '—')))
        if (f.targetText) line.append(node('small', f.targetText))
        if (f.firstText) line.append(node('small', t('排首位的记忆 · ', 'First result · ') + f.firstText))
        failures.append(line)
      }
      report.append(failures)
    }
  }
  el('personal').onclick = () => work(evaluate, t('正在本地逐题对照…', 'Comparing locally…'))
  work(() => refresh())
})()
