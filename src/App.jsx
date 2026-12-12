import { useEffect, useRef, useState } from 'react'
import { useStore } from './store'
import { readCardFromPng } from './lib/card.js'
import { normalizeWorld } from './lib/worldinfo.js'
import { buildMessages, currentText } from './lib/prompt.js'
import { streamChat } from './lib/api.js'

export default function App() {
  const state = useStore()
  const [tab, setTab] = useState('chat')
  const abortRef = useRef(null)

  async function send(text) {
    const st = useStore.getState()
    if (st.streaming) return
    if (!st.card) return st.setError('先导入一张角色卡吧')
    if (!st.settings.model) return st.setError('先去设置里填个模型名')

    if (text.trim()) st.addUser(text.trim())
    st.beginAssistant()

    const after = useStore.getState()
    const built = buildMessages({
      card: after.card,
      world: after.world,
      messages: after.messages,
      settings: after.settings,
    })

    const ctrl = new AbortController()
    abortRef.current = ctrl
    try {
      for await (const delta of streamChat({
        baseURL: after.settings.baseURL,
        apiKey: after.settings.apiKey,
        model: after.settings.model,
        temperature: after.settings.temperature,
        maxTokens: after.settings.maxTokens,
        messages: built.messages,
        signal: ctrl.signal,
      })) {
        useStore.getState().appendDelta(delta)
      }
    } catch (err) {
      if (err?.name !== 'AbortError') useStore.getState().setError(err?.message || '请求失败了')
    } finally {
      useStore.getState().endStreaming()
      abortRef.current = null
    }
  }

  function stop() {
    abortRef.current?.abort()
    useStore.getState().endStreaming()
  }

  function regenerate() {
    if (useStore.getState().streaming) return
    const before = useStore.getState().messages.length
    useStore.getState().dropTrailingAssistant()
    if (before > 0) send('')
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="who">
          <span className="dot" />
          <strong>{state.card?.name || '还没角色'}</strong>
          {state.world?.entries?.length ? (
            <span className="tag">{state.world.entries.filter((e) => e.enabled).length} 条世界书</span>
          ) : null}
        </div>
        <div className="top-actions">
          {state.messages.length > 0 && (
            <button className="ghost" onClick={() => useStore.getState().clearChat()}>
              清空
            </button>
          )}
        </div>
      </header>

      {state.error && (
        <div className="error" onClick={() => useStore.getState().setError('')}>
          {state.error}
        </div>
      )}

      <main className="content">
        {tab === 'chat' && (
          <ChatPanel onSend={send} onRegenerate={regenerate} onStop={stop} />
        )}
        {tab === 'card' && <CardPanel />}
        {tab === 'world' && <WorldPanel />}
        {tab === 'settings' && <SettingsPanel />}
      </main>

      <nav className="tabs">
        {[
          ['chat', '聊天'],
          ['card', '角色卡'],
          ['world', '世界书'],
          ['settings', '设置'],
        ].map(([key, label]) => (
          <button
            key={key}
            className={tab === key ? 'tab active' : 'tab'}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </nav>
    </div>
  )
}

/* ---------------- 聊天 ---------------- */

function ChatPanel({ onSend, onRegenerate, onStop }) {
  const { messages, card, streaming } = useStore()
  const [text, setText] = useState('')
  const scroller = useRef(null)

  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, streaming])

  function submit() {
    const t = text.trim()
    if (!t || streaming) return
    setText('')
    onSend(t)
  }

  if (!card) {
    return (
      <div className="empty">
        <p>还没有角色卡</p>
        <p className="dim">去「角色卡」页丢一张酒馆的 PNG 进来</p>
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
          <Bubble key={m.id} msg={m} isLast={i === messages.length - 1} streaming={streaming} />
        ))}
      </div>

      <div className="composer">
        <textarea
          rows={1}
          value={text}
          placeholder={streaming ? '她正在写…' : `对 ${card.name} 说点什么`}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              submit()
            }
          }}
        />
        {streaming ? (
          <button className="danger" onClick={onStop}>
            停
          </button>
        ) : (
          <button className="primary" onClick={submit}>
            发
          </button>
        )}
      </div>

      <div className="chat-tools">
        <button className="ghost" onClick={onRegenerate} disabled={streaming || !messages.length}>
          重新生成
        </button>
        <span className="dim">
          {messages.length} 条 · 第 {messages.filter((m) => m.role === 'user').length} 轮
        </span>
      </div>
    </div>
  )
}

function Bubble({ msg, isLast, streaming }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const content = currentText(msg)
  const isUser = msg.role === 'user'
  const total = msg.swipes?.length || 1
  const index = (msg.swipe ?? 0) + 1
  const pending = streaming && isLast && !content

  function startEdit() {
    setDraft(content)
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
            <button className="mini" onClick={startEdit}>
              改
            </button>
            <button className="mini" onClick={() => useStore.getState().removeMessage(msg.id)}>
              删
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

/* ---------------- 角色卡 ---------------- */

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
