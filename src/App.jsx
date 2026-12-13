import { useEffect, useRef, useState } from 'react'
import { useStore } from './store'
import { readCardFromPng } from './lib/card.js'
import { normalizeWorld } from './lib/worldinfo.js'
import { buildMessages, currentText, visibleText } from './lib/prompt.js'
import { streamChat, chatOnce } from './lib/api.js'
import { shrinkImage } from './lib/image.js'
import { PRESETS, EDITABLE, FONTS, toHex, fontIdOf, getPreset } from './theme.js'
import { STATUS_FIELDS, extractStatus, hasStatus } from './lib/status.js'

const VIEW_TITLES = { card: '角色卡', world: '世界书', theme: '外观', settings: '设置' }

export default function App() {
  const state = useStore()
  const [view, setView] = useState('chat')
  const [drawer, setDrawer] = useState(false)
  const [statusOpen, setStatusOpen] = useState(false)
  const [directorOpen, setDirectorOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [busySuggest, setBusySuggest] = useState(false)
  const abortRef = useRef(null)

  // 一轮生成：流式写进当前 streamId 那条消息
  async function run(messages) {
    const st = useStore.getState()
    if (!st.settings.model) return st.setError('先去设置里填个模型名')

    const built = buildMessages({
      card: st.card,
      world: st.world,
      messages,
      settings: st.settings,
      status: st.status,
      director: st.director,
    })

    const ctrl = new AbortController()
    abortRef.current = ctrl
    let ok = false
    try {
      for await (const delta of streamChat({
        baseURL: st.settings.baseURL,
        apiKey: st.settings.apiKey,
        model: st.settings.model,
        temperature: st.settings.temperature,
        maxTokens: st.settings.maxTokens,
        messages: built.messages,
        signal: ctrl.signal,
      })) {
        useStore.getState().appendDelta(delta)
      }
      ok = true
    } catch (err) {
      if (err?.name !== 'AbortError') useStore.getState().setError(err?.message || '请求失败了')
    } finally {
      useStore.getState().endStreaming()
      abortRef.current = null
      if (ok) {
        harvestStatus()
        useStore.getState().tickDirector()
      }
    }
  }

  // 回复写完后把结尾的状态块抽出来，塞进状态栏
  function harvestStatus() {
    const st = useStore.getState()
    if (!st.settings.statusBar) return
    const last = [...st.messages].reverse().find((m) => m.role === 'assistant')
    if (!last) return
    const { status } = extractStatus(currentText(last))
    if (status) st.replaceStatus({ ...st.status, ...status })
  }

  async function send(text) {
    const st = useStore.getState()
    if (st.streaming) return
    if (!st.card) return st.setError('先导入一张角色卡吧')
    if (text.trim()) st.addUser(text.trim())
    st.beginAssistant()
    // 刚插进去的占位消息是空的，buildMessages 会自己滤掉
    await run(useStore.getState().messages)
  }

  // 在这一条上重新要一个版本：拿它之前的对话重新生成，后面的记录不动
  async function regenerateAt(id) {
    const st = useStore.getState()
    if (st.streaming || !st.card) return
    const index = st.messages.findIndex((m) => m.id === id)
    if (index < 0) return
    const before = st.messages.slice(0, index)
    st.beginSwipe(id)
    await run(before)
  }

  async function regenerate() {
    const st = useStore.getState()
    if (st.streaming) return
    const last = [...st.messages].reverse().find((m) => m.role === 'assistant')
    if (last) return regenerateAt(last.id)
    return send('')
  }

  function stop() {
    abortRef.current?.abort()
    useStore.getState().endStreaming()
  }

  // 回溯：这条之前保留，这条本身的内容放回输入框
  function rewind(id) {
    const st = useStore.getState()
    const index = st.messages.findIndex((m) => m.id === id)
    if (index < 0) return
    setDraft(visibleText(st.messages[index]))
    st.clearSuggestions()
    st.truncateFrom(index)
  }

  // 灵感回复：让模型给三条"你"可以接的话
  async function suggest() {
    const st = useStore.getState()
    if (busySuggest || st.streaming) return
    if (!st.card) return st.setError('先导入一张角色卡吧')
    if (st.messages.length < 1) return st.setError('先聊两句，我才好帮你想')

    setBusySuggest(true)
    try {
      const recent = st.messages
        .slice(-6)
        .map((m) => `${m.role === 'user' ? st.settings.userName : st.card.name}：${visibleText(m)}`)
        .join('\n')
      const prompt = `下面是一段角色扮演对话：\n\n${recent}\n\n请你扮演「${st.settings.userName}」，给出三条接下来可以说的回应。要求：每条 15 到 40 个字，口吻自然，具体，能推动剧情，不要写旁白解释。\n只输出 JSON 数组，例如 ["……","……","……"]，不要任何其他文字。`
      const raw = await chatOnce({
        baseURL: st.settings.baseURL,
        apiKey: st.settings.apiKey,
        model: st.settings.model,
        messages: [{ role: 'user', content: prompt }],
        maxTokens: 400,
        temperature: 0.95,
      })
      useStore.getState().setSuggestions(parseSuggestions(raw))
    } catch (err) {
      useStore.getState().setError(err?.message || '想不出主意了')
    } finally {
      setBusySuggest(false)
    }
  }

  return (
    <>
      <div className="bg" />
      <div className="veil" />
      {state.settings.bubbleCss ? <style>{state.settings.bubbleCss}</style> : null}

      <div className="app">
        <header className="topbar">
          {view === 'chat' ? (
            <>
              <div className="who">
                <span className="dot" />
                <strong>{state.card?.name || '还没角色'}</strong>
                {state.director?.turns > 0 ? <span className="tag">导演</span> : null}
              </div>
              <button className="icon-btn dots" onClick={() => setDrawer(true)} aria-label="其他功能">
                <i />
                <i />
                <i />
              </button>
            </>
          ) : (
            <>
              <button className="icon-btn back" onClick={() => setView('chat')} aria-label="返回">
                ‹
              </button>
              <strong>{VIEW_TITLES[view]}</strong>
              <span className="icon-btn ghost" />
            </>
          )}
        </header>

        {view === 'chat' && state.settings.statusBar && hasStatus(state.status) ? (
          <button className="statusbar" onClick={() => setStatusOpen(true)}>
            <span className="sb-main">
              {[state.status.time, state.status.place, state.status.weather]
                .filter(Boolean)
                .join(' · ')}
            </span>
            {state.status.char || state.status.user || state.status.quest ? (
              <span className="sb-sub">
                {[
                  state.status.char && `${state.card?.name || '她'} ${state.status.char}`,
                  state.status.user && `我 ${state.status.user}`,
                  state.status.quest && `☐ ${state.status.quest}`,
                ]
                  .filter(Boolean)
                  .join('   ')}
              </span>
            ) : null}
          </button>
        ) : null}

        {state.error && (
          <div className="error" onClick={() => useStore.getState().setError('')}>
            {state.error}
          </div>
        )}

        <main className="content">
          {view === 'chat' && (
            <ChatPanel
              onSend={send}
              onStop={stop}
              onRegenerate={regenerateAt}
              onRewind={rewind}
              onSuggest={suggest}
              busySuggest={busySuggest}
              draft={draft}
              setDraft={setDraft}
            />
          )}
          {view === 'card' && <CardPanel />}
          {view === 'world' && <WorldPanel />}
          {view === 'theme' && <ThemePanel />}
          {view === 'settings' && <SettingsPanel />}
        </main>
      </div>

      {drawer && (
        <Drawer
          onClose={() => setDrawer(false)}
          onGo={(key) => {
            setView(key)
            setDrawer(false)
          }}
          onRegenerate={() => {
            setDrawer(false)
            regenerate()
          }}
          onDirector={() => {
            setDrawer(false)
            setDirectorOpen(true)
          }}
          onBranch={() => {
            useStore.getState().branchSession()
            setDrawer(false)
          }}
          onNew={() => {
            useStore.getState().newSession()
            setDrawer(false)
          }}
        />
      )}

      {statusOpen && <StatusSheet onClose={() => setStatusOpen(false)} />}
      {directorOpen && <DirectorSheet onClose={() => setDirectorOpen(false)} />}
    </>
  )
}

function parseSuggestions(raw) {
  const text = String(raw || '').replace(/```[a-z]*\n?/gi, '').trim()
  try {
    const arr = JSON.parse(text)
    if (Array.isArray(arr)) {
      return arr.map((x) => String(x).trim()).filter(Boolean).slice(0, 3)
    }
  } catch {
    // 模型没听话，按行拆
  }
  return text
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.、)])\s*/, '').replace(/^["']|["'],?$/g, '').trim())
    .filter((line) => line.length > 1)
    .slice(0, 3)
}

/* ---------------- 侧边抽屉 ---------------- */

const DRAWER_ITEMS = [
  ['card', '角色卡'],
  ['world', '世界书'],
  ['theme', '外观'],
  ['settings', '设置'],
]

export function Drawer({ onClose, onGo, onRegenerate, onDirector, onBranch, onNew }) {
  const { card, world, messages, streaming, sessions, activeId, director } = useStore()

  const hint = {
    card: card ? card.name : '还没导入',
    world: world?.entries?.length ? `${world.entries.length} 条` : '没有',
    theme: '皮肤 · 颜色 · 背景',
    settings: '接口 · 模型 · 扮演',
  }

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label="其他功能">
        <div className="drawer-top">
          <p className="drawer-kicker">其他功能</p>
          <p className="drawer-name">{card?.name || '还没角色'}</p>
        </div>

        <div className="drawer-list">
          {DRAWER_ITEMS.map(([key, label]) => (
            <button className="drawer-item" key={key} onClick={() => onGo(key)}>
              <span className="di-label">{label}</span>
              <span className="di-hint">{hint[key]}</span>
              <span className="di-arrow">›</span>
            </button>
          ))}
        </div>

        <div className="drawer-list">
          <button className="drawer-item" onClick={onDirector}>
            <span className="di-label">导演模式</span>
            <span className="di-hint">{director?.turns > 0 ? `还剩 ${director.turns} 轮` : '关着'}</span>
            <span className="di-arrow">›</span>
          </button>
          <button
            className="drawer-item"
            onClick={onRegenerate}
            disabled={streaming || !messages.length}
          >
            <span className="di-label">重新生成</span>
            <span className="di-arrow">↻</span>
          </button>
          <button className="drawer-item" onClick={onBranch} disabled={!messages.length}>
            <span className="di-label">分支</span>
            <span className="di-hint">复制成另一条线</span>
          </button>
          <button className="drawer-item" onClick={onNew}>
            <span className="di-label">新对话</span>
          </button>
        </div>

        {sessions.length > 0 && (
          <div className="drawer-list">
            <p className="drawer-kicker">存档</p>
            {sessions
              .slice()
              .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
              .slice(0, 6)
              .map((s) => (
                <button
                  className={s.id === activeId ? 'drawer-item on' : 'drawer-item'}
                  key={s.id}
                  onClick={() => {
                    useStore.getState().switchSession(s.id)
                    onClose()
                  }}
                >
                  <span className="di-label">{s.title}</span>
                  <span className="di-hint">{s.messages?.length || 0} 条</span>
                  <span className="di-arrow">›</span>
                </button>
              ))}
          </div>
        )}

        <button
          className="drawer-item"
          onClick={() => {
            useStore.getState().clearChat()
            onClose()
          }}
        >
          <span className="di-label">清空对话</span>
          <span className="di-hint">{messages.length} 条</span>
        </button>

        <p className="drawer-foot">聊天是正事，其他都收在这里。</p>
      </aside>
    </>
  )
}

/* ---------------- 浮层 ---------------- */

function Sheet({ title, onClose, children }) {
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="sheet" role="dialog" aria-label={title}>
        <div className="sheet-head">
          <strong>{title}</strong>
          <button className="icon-btn" onClick={onClose} aria-label="关闭">
            ✕
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </>
  )
}

function StatusSheet({ onClose }) {
  const { status } = useStore()
  return (
    <Sheet title="状态栏" onClose={onClose}>
      <p className="note-line">每轮自动更新，哪一格不对就手改，改完直接落进下一轮的上下文。</p>
      {STATUS_FIELDS.map((f) => (
        <label className="field" key={f.key}>
          <span>{f.label}</span>
          <input
            value={status[f.key] || ''}
            onChange={(e) => useStore.getState().setStatus({ [f.key]: e.target.value })}
            placeholder="—"
          />
        </label>
      ))}
      <div className="theme-tools">
        <button className="ghost" onClick={() => useStore.getState().clearStatus()}>
          清空
        </button>
        <button className="primary" onClick={onClose}>
          好了
        </button>
      </div>
    </Sheet>
  )
}

function DirectorSheet({ onClose }) {
  const { director } = useStore()
  const [text, setText] = useState(director?.text || '')
  const [turns, setTurns] = useState(Math.max(1, director?.turns || 1))

  return (
    <Sheet title="导演模式" onClose={onClose}>
      <p className="note-line">她看不见这里写的字。下一轮会悄悄朝这个方向走，轮数用完自动关掉。</p>
      <label className="field">
        <span>想发生什么</span>
        <textarea
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="比如：让她先开口，问你为什么迟到"
        />
      </label>
      <label className="field">
        <span>持续 {turns} 轮</span>
        <input
          type="range"
          min="1"
          max="10"
          value={turns}
          onChange={(e) => setTurns(Number(e.target.value))}
        />
      </label>
      <div className="theme-tools">
        <button
          className="ghost"
          onClick={() => {
            useStore.getState().setDirector('', 0)
            onClose()
          }}
        >
          关掉导演
        </button>
        <button
          className="primary"
          disabled={!text.trim()}
          onClick={() => {
            useStore.getState().setDirector(text, turns)
            onClose()
          }}
        >
          开始
        </button>
      </div>
    </Sheet>
  )
}

/* ---------------- 聊天 ---------------- */

function ChatPanel({ onSend, onStop, onRegenerate, onRewind, onSuggest, busySuggest, draft, setDraft }) {
  const { messages, card, streaming, suggestions } = useStore()
  const scroller = useRef(null)

  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, streaming])

  function submit() {
    const t = draft.trim()
    if (!t || streaming) return
    setDraft('')
    onSend(t)
  }

  if (!card) {
    return (
      <div className="empty">
        <p>还没有角色卡</p>
        <p className="dim">右上角三个点 → 角色卡，丢一张酒馆的 PNG 进来</p>
      </div>
    )
  }

  return (
    <div className="chat">
      <div className="messages" ref={scroller}>
        {messages.length === 0 && (
          <div className="empty">
            <p>卡已经读进来了：{card.name}</p>
            <button className="primary" onClick={() => useStore.getState().startChat(0)}>
              从开场白开始
            </button>
          </div>
        )}
        {messages.map((m, i) => (
          <Bubble
            key={m.id}
            msg={m}
            isLast={i === messages.length - 1}
            streaming={streaming}
            onRegenerate={onRegenerate}
            onRewind={onRewind}
          />
        ))}
      </div>

      {suggestions.length > 0 && (
        <div className="suggestions">
          {suggestions.map((text, i) => (
            <button
              className="sugg"
              key={i}
              onClick={() => {
                setDraft(text)
                useStore.getState().clearSuggestions()
              }}
            >
              {text}
            </button>
          ))}
          <button className="sugg close" onClick={() => useStore.getState().clearSuggestions()}>
            ✕
          </button>
        </div>
      )}

      <div className="composer">
        <button
          className="tool-btn"
          onClick={onSuggest}
          disabled={streaming || busySuggest}
          aria-label="灵感回复"
        >
          {busySuggest ? '…' : '✦'}
        </button>
        <textarea
          rows={1}
          value={draft}
          placeholder={streaming ? '她正在写…' : `对 ${card.name} 说点什么`}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              submit()
            }
          }}
        />
        <button
          className={streaming ? 'send-btn stop' : 'send-btn'}
          onClick={streaming ? onStop : submit}
          aria-label={streaming ? '停止' : '发送'}
        >
          {streaming ? '■' : '↑'}
        </button>
      </div>
    </div>
  )
}

function Bubble({ msg, isLast, streaming, onRegenerate, onRewind }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const raw = currentText(msg)
  const content = visibleText(msg)
  const isUser = msg.role === 'user'
  const total = msg.swipes?.length || 1
  const index = (msg.swipe ?? 0) + 1
  const pending = streaming && isLast && !raw

  function startEdit() {
    setDraft(raw)
    setEditing(true)
  }

  function save() {
    useStore.getState().editMessage(msg.id, draft)
    setEditing(false)
  }

  return (
    <div className={isUser ? 'msg user' : 'msg'}>
      {!isUser && <div className="avatar">{useStore.getState().card?.name?.[0] || '·'}</div>}
      <div className="bubble-wrap">
        <div className={isUser ? 'bubble mine' : 'bubble'}>
          {editing ? (
            <div className="edit-box">
              <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={6} />
              <div className="row">
                <button className="primary" onClick={save}>
                  存
                </button>
                <button className="ghost" onClick={() => setEditing(false)}>
                  算了
                </button>
              </div>
            </div>
          ) : pending ? (
            <span className="typing">···</span>
          ) : (
            <div className="text">{content || '（空）'}</div>
          )}
        </div>

        {!editing && (
          <div className="actions">
            {total > 1 && (
              <>
                <button
                  className="mini"
                  onClick={() => useStore.getState().swipe(msg.id, -1)}
                  disabled={index <= 1}
                >
                  ‹
                </button>
                <span className="dim">
                  {index}/{total}
                </span>
                <button
                  className="mini"
                  onClick={() => useStore.getState().swipe(msg.id, 1)}
                  disabled={index >= total}
                >
                  ›
                </button>
              </>
            )}
            {!isUser && (
              <button className="mini" onClick={() => onRegenerate?.(msg.id)} disabled={streaming}>
                ↻
              </button>
            )}
            <button className="mini" onClick={startEdit}>
              改
            </button>
            <button className="mini" onClick={() => useStore.getState().removeMessage(msg.id)}>
              删
            </button>
            <button className="mini" onClick={() => onRewind?.(msg.id)} disabled={streaming}>
              回溯
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function CardPanel() {
  const { card, world } = useStore()
  const [greetIndex, setGreetIndex] = useState(0)
  const greetings = card ? [card.firstMes, ...(card.alternateGreetings || [])].filter(Boolean) : []

  async function onPick(event) {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const raw = file.name.toLowerCase().endsWith('.json')
        ? JSON.parse(await file.text())
        : await readCardFromPng(file)
      useStore.getState().importCard(raw)
      setGreetIndex(0)
    } catch (err) {
      useStore.getState().setError(err.message || '读不了这张卡')
    }
    event.target.value = ''
  }

  return (
    <div className="panel">
      <label className="file-drop">
        <input type="file" accept=".png,.json,image/png" onChange={onPick} />
        <span>点这里选角色卡（PNG 或 JSON）</span>
      </label>

      {!card && <p className="dim">支持 SillyTavern 的 V1 / V2 / V3 卡，卡里带的世界书也会一起读进来。</p>}

      {card && (
        <>
          <div className="card-head">
            <h2>{card.name}</h2>
            <div className="dim">
              {[card.creator && `by ${card.creator}`, card.version && `v${card.version}`]
                .filter(Boolean)
                .join(' · ')}
            </div>
            {card.tags?.length ? (
              <div className="tags">
                {card.tags.map((t) => (
                  <span className="tag" key={t}>
                    {t}
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          {card.description && <Section title="设定" text={card.description} />}
          {card.personality && <Section title="性格" text={card.personality} />}
          {card.scenario && <Section title="场景" text={card.scenario} />}
          {card.mesExample && <Section title="对话示例" text={card.mesExample} />}
          {card.systemPrompt && <Section title="角色专用系统提示" text={card.systemPrompt} />}
          {card.postHistory && <Section title="后置指令" text={card.postHistory} />}
          {world?.entries?.length ? (
            <div className="block">
              <h3>卡内世界书</h3>
              <p>
                {world.entries.length} 条，去「世界书」页能逐条开关
              </p>
            </div>
          ) : null}

          {greetings.length > 0 && (
            <div className="block">
              <h3>开场白（{greetings.length}）</h3>
              {greetings.map((g, i) => (
                <div
                  key={i}
                  className={i === greetIndex ? 'greet active' : 'greet'}
                  onClick={() => setGreetIndex(i)}
                >
                  <span className="dim">#{i + 1}</span> {g.slice(0, 90)}
                  {g.length > 90 ? '…' : ''}
                </div>
              ))}
              <button className="primary" onClick={() => useStore.getState().startChat(greetIndex)}>
                用这段开场，重新开始
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function Section({ title, text }) {
  const [open, setOpen] = useState(false)
  const short = text.length > 140 && !open
  return (
    <div className="block">
      <h3>{title}</h3>
      <p className={short ? 'clamp' : ''} onClick={() => setOpen(!open)}>
        {text}
      </p>
    </div>
  )
}

/* ---------------- 世界书 ---------------- */

function WorldPanel() {
  const { world } = useStore()

  async function onPick(event) {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const json = JSON.parse(await file.text())
      const next = normalizeWorld(json, file.name.replace(/\.json$/i, ''))
      useStore.getState().setWorld(next)
    } catch (err) {
      useStore.getState().setError(err.message || '读不了这个世界书')
    }
    event.target.value = ''
  }

  function toggle(id) {
    useStore.setState((s) => ({
      world: {
        ...s.world,
        entries: s.world.entries.map((e) => (e.id === id ? { ...e, enabled: !e.enabled } : e)),
      },
    }))
  }

  return (
    <div className="panel">
      <label className="file-drop">
        <input type="file" accept=".json,application/json" onChange={onPick} />
        <span>导入世界书 JSON</span>
      </label>

      {!world && <p className="dim">没世界书也能聊，导入后关键词一出现，设定就会自动塞进上下文。</p>}

      {world && (
        <>
          <h2>
            {world.name || '世界书'} <span className="dim">{world.entries.length} 条</span>
          </h2>
          {world.entries.map((e) => (
            <div className={e.enabled ? 'entry' : 'entry off'} key={e.id}>
              <div className="entry-head">
                <button className="mini" onClick={() => toggle(e.id)}>
                  {e.enabled ? '开' : '关'}
                </button>
                <strong>{e.comment || `#${e.id}`}</strong>
                <span className="dim">序 {e.order}</span>
              </div>
              <div className="keys">
                {(e.keys.length ? e.keys : ['（无关键词，靠常驻）']).map((k) => (
                  <span className="key" key={k}>
                    {k}
                  </span>
                ))}
              </div>
              <p className="clamp">{e.content}</p>
            </div>
          ))}
        </>
      )}
    </div>
  )
}

/* ---------------- 设置 ---------------- */

function SettingsPanel() {
  const { settings } = useStore()
  const set = (k) => (e) => useStore.getState().setSettings({ [k]: e.target.value })

  return (
    <div className="panel">
      <h2>接口</h2>
      <Field label="Base URL" hint="OpenAI 兼容，末尾不用带 /chat/completions">
        <input value={settings.baseURL} onChange={set('baseURL')} placeholder="https://api.deepseek.com/v1" />
      </Field>
      <Field label="API Key" hint="只存在这台设备的 localStorage 里">
        <input type="password" value={settings.apiKey} onChange={set('apiKey')} placeholder="sk-..." />
      </Field>
      <Field label="模型">
        <input value={settings.model} onChange={set('model')} placeholder="deepseek-chat" />
      </Field>

      <h2>扮演</h2>
      <Field label="你的名字" hint="prompt 里的 {{user}}">
        <input value={settings.userName} onChange={set('userName')} />
      </Field>
      <Field label={`温度 ${settings.temperature}`}>
        <input
          type="range"
          min="0"
          max="1.5"
          step="0.05"
          value={settings.temperature}
          onChange={(e) => useStore.getState().setSettings({ temperature: Number(e.target.value) })}
        />
      </Field>
      <Field label="单次回复字数上限">
        <input
          type="number"
          value={settings.maxTokens}
          onChange={(e) => useStore.getState().setSettings({ maxTokens: Number(e.target.value) })}
        />
      </Field>
      <Field label="上下文预算（token）" hint="超了就从最早的对话开始丢">
        <input
          type="number"
          value={settings.contextBudget}
          onChange={(e) => useStore.getState().setSettings({ contextBudget: Number(e.target.value) })}
        />
      </Field>

      <p className="dim">
        都改完不用保存，立刻生效。换个模型或端点就换一组填就行。
      </p>
    </div>
  )
}

function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <em className="dim">{hint}</em>}
    </label>
  )
}

/* ---------------- 外观 ---------------- */

function ThemePanel() {
  const { settings } = useStore()
  const theme = settings.theme || getPreset('paper')
  const vars = theme.vars
  const num = (key, fallback) => parseFloat(vars[key]) || fallback
  const pretty = (key, fallback, digits = 2) => Number(num(key, fallback).toFixed(digits))

  const setVar = (key, value) => useStore.getState().updateVar(key, value)

  async function onBg(event) {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      useStore.getState().setBgImage(await shrinkImage(file))
    } catch {
      useStore.getState().setError('这张图读不了，换一张试试')
    }
    event.target.value = ''
  }

  function exportTheme() {
    const blob = new Blob([JSON.stringify({ name: theme.name, vars, bubbleCss: settings.bubbleCss }, null, 2)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `rp-theme-${theme.id}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function importTheme(event) {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const json = JSON.parse(await file.text())
      if (!json.vars || typeof json.vars !== 'object') throw new Error('这不是主题文件')
      useStore.getState().setTheme({ id: 'custom', name: json.name || '导入的皮肤', vars: json.vars })
      if (typeof json.bubbleCss === 'string') useStore.getState().setBubbleCss(json.bubbleCss)
    } catch (err) {
      useStore.getState().setError(err.message || '导入失败了')
    }
    event.target.value = ''
  }

  return (
    <div className="panel">
      <h2>预设皮肤</h2>
      <div className="themes">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            className={theme.id === p.id ? 'theme-card on' : 'theme-card'}
            style={{
              background: p.vars['--bg'],
              color: p.vars['--text'],
              borderColor: p.vars['--border'],
            }}
            onClick={() => useStore.getState().applyPreset(p.id)}
          >
            <span className="theme-name">{p.name}</span>
            <span className="theme-note" style={{ color: p.vars['--dim'] }}>
              {p.note}
            </span>
            <span className="swatch">
              <i style={{ background: p.vars['--them'] }} />
              <i style={{ background: p.vars['--me'] }} />
              <i style={{ background: p.vars['--accent'] }} />
            </span>
          </button>
        ))}
      </div>

      <h2>自己调颜色</h2>
      <div className="colors">
        {EDITABLE.map((f) => (
          <label className="color-row" key={f.key}>
            <span>{f.label}</span>
            <input
              type="color"
              value={toHex(vars[f.key])}
              onChange={(e) => setVar(f.key, e.target.value)}
            />
          </label>
        ))}
      </div>
      <p className="note-line">渐变和透明的气泡在这一栏会变成纯色，预设本身不受影响。</p>

      <h2>排版</h2>
      <Field label={`圆角 ${pretty('--radius', 14, 0)}px`}>
        <input
          type="range"
          min="0"
          max="28"
          value={pretty('--radius', 14, 0)}
          onChange={(e) => setVar('--radius', `${e.target.value}px`)}
        />
      </Field>
      <Field label={`字号 ${pretty('--fs', 14.5, 1)}`}>
        <input
          type="range"
          min="12"
          max="20"
          step="0.5"
          value={pretty('--fs', 14.5, 1)}
          onChange={(e) => setVar('--fs', `${e.target.value}px`)}
        />
      </Field>
      <Field label={`行高 ${pretty('--lh', 1.8)}`}>
        <input
          type="range"
          min="1.3"
          max="2.4"
          step="0.05"
          value={pretty('--lh', 1.8)}
          onChange={(e) => setVar('--lh', e.target.value)}
        />
      </Field>
      <Field label="字体">
        <select
          value={fontIdOf(vars['--font'])}
          onChange={(e) => {
            const font = FONTS.find((f) => f.id === e.target.value)
            if (font) setVar('--font', font.value)
          }}
        >
          {FONTS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </Field>

      <h2>背景图</h2>
      <label className="file-drop">
        <input type="file" accept="image/*" onChange={onBg} />
        <span>{settings.bgImage ? '换一张背景图' : '选一张图当背景'}</span>
      </label>
      {settings.bgImage && (
        <>
          <Field label={`图片浓度 ${Math.round((settings.bgOpacity ?? 0.55) * 100)}%`}>
            <input
              type="range"
              min="0.1"
              max="1"
              step="0.05"
              value={settings.bgOpacity ?? 0.55}
              onChange={(e) => useStore.getState().setBgOpacity(Number(e.target.value))}
            />
          </Field>
          <Field label={`压暗 ${Math.round((settings.veil ?? 0.35) * 100)}%`}>
            <input
              type="range"
              min="0"
              max="0.85"
              step="0.05"
              value={settings.veil ?? 0.35}
              onChange={(e) => useStore.getState().setVeil(Number(e.target.value))}
            />
          </Field>
          <button className="ghost" onClick={() => useStore.getState().setBgImage('')}>
            把背景图去掉
          </button>
        </>
      )}

      <h2>气泡样式</h2>
      <p className="note-line">
        直接写 CSS，选择器从 .bubble 开始，想改哪个元素就写哪个。留空就是默认样式，改坏了清空就回来。
      </p>
      <textarea
        className="css-box"
        rows={6}
        spellCheck={false}
        value={settings.bubbleCss}
        onChange={(e) => useStore.getState().setBubbleCss(e.target.value)}
        placeholder={'.bubble { backdrop-filter: blur(10px); }\n.bubble.mine { box-shadow: 0 10px 30px rgba(0,0,0,.18); }'}
      />
      <div className="theme-tools">
        <button className="ghost" onClick={() => useStore.getState().setBubbleCss('')}>
          气泡恢复默认
        </button>
      </div>

      <div className="theme-tools">
        <button className="ghost" onClick={exportTheme}>
          导出主题
        </button>
        <label className="ghost" style={{ textAlign: 'center', padding: '8px 14px' }}>
          导入主题
          <input type="file" accept=".json,application/json" onChange={importTheme} hidden />
        </label>
        <button className="ghost" onClick={() => useStore.getState().applyPreset('paper')}>
          回到纸页
        </button>
      </div>
      <p className="note-line">导出的 JSON 存一份，等于把你的皮肤带走，换台设备也能导入。</p>
    </div>
  )
}
