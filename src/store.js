import { create } from 'zustand'
import { normalizeCard } from './lib/card.js'
import { applyTheme, getPreset } from './theme.js'

const KEY = 'rpfront.v1'
const uid = () => Math.random().toString(36).slice(2, 10)

const defaultSettings = {
  baseURL: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'deepseek-chat',
  temperature: 0.95,
  maxTokens: 900,
  contextBudget: 6000,
  userName: '我',
  theme: getPreset('paper'),
  bgImage: '',
  bgOpacity: 0.55,
  veil: 0.35,
  bubbleCss: '',
  statusBar: true,
}

function loadSaved() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {}
  } catch {
    return {}
  }
}

const saved = loadSaved()

function snapshot(state) {
  return {
    id: state.activeId || uid(),
    title: state.sessionTitle || state.card?.name || '新对话',
    messages: state.messages,
    status: state.status,
    updatedAt: Date.now(),
  }
}

export const useStore = create((set, get) => ({
  settings: { ...defaultSettings, ...(saved.settings || {}) },
  card: saved.card || null,
  world: saved.world || null,
  messages: saved.messages || [],
  status: saved.status || {},
  sessions: saved.sessions || [],
  activeId: saved.activeId || null,
  sessionTitle: saved.sessionTitle || '',
  director: saved.director || { text: '', turns: 0 },
  suggestions: [],
  error: '',
  streaming: false,
  streamId: null,

  setSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),

  applyPreset: (id) => set((s) => ({ settings: { ...s.settings, theme: getPreset(id) } })),

  setTheme: (theme) => set((s) => ({ settings: { ...s.settings, theme } })),

  // 改任何一个颜色都会变成"自定义"，预设还能一键回去
  updateVar: (key, value) =>
    set((s) => {
      const theme = s.settings.theme || getPreset('paper')
      return {
        settings: {
          ...s.settings,
          theme: { id: 'custom', name: '自定义', vars: { ...theme.vars, [key]: value } },
        },
      }
    }),

  setBgImage: (bgImage) => set((s) => ({ settings: { ...s.settings, bgImage } })),
  setBgOpacity: (bgOpacity) => set((s) => ({ settings: { ...s.settings, bgOpacity } })),
  setVeil: (veil) => set((s) => ({ settings: { ...s.settings, veil } })),
  setBubbleCss: (bubbleCss) => set((s) => ({ settings: { ...s.settings, bubbleCss } })),

  importCard: (raw) => {
    const card = normalizeCard(raw)
    set({
      card,
      world: card.world || null,
      messages: [],
      status: {},
      sessionTitle: card.name,
      activeId: null,
      error: '',
    })
  },

  setWorld: (world) => set({ world }),

  startChat: (greeting = 0) => {
    const { card } = get()
    if (!card) return
    const text =
      [card.firstMes, ...(card.alternateGreetings || [])].filter(Boolean)[greeting] || ''
    set({
      messages: [{ id: uid(), role: 'assistant', swipes: [text], swipe: 0 }],
      error: '',
      activeId: null,
      sessionTitle: card.name,
    })
  },

  clearChat: () => set({ messages: [] }),

  addUser: (text) =>
    set((s) => ({
      messages: [...s.messages, { id: uid(), role: 'user', swipes: [text], swipe: 0 }],
    })),

  beginAssistant: () =>
    set((s) => {
      const id = uid()
      return {
        messages: [...s.messages, { id, role: 'assistant', swipes: [''], swipe: 0 }],
        streaming: true,
        streamId: id,
        error: '',
      }
    }),

  // 在已有消息上开一个新版本，用来做 swipe / 重新生成
  beginSwipe: (id) =>
    set((s) => ({
      messages: s.messages.map((m) =>
        m.id === id ? { ...m, swipes: [...m.swipes, ''], swipe: m.swipes.length } : m,
      ),
      streaming: true,
      streamId: id,
      error: '',
    })),

  appendDelta: (delta) =>
    set((s) => {
      if (!s.streamId) return s
      return {
        messages: s.messages.map((m) => {
          if (m.id !== s.streamId) return m
          const swipes = m.swipes.slice()
          swipes[m.swipe] = (swipes[m.swipe] || '') + delta
          return { ...m, swipes }
        }),
      }
    }),

  endStreaming: () => set({ streaming: false, streamId: null }),

  setError: (error) => set({ error, streaming: false, streamId: null }),

  swipe: (id, dir) =>
    set((s) => ({
      messages: s.messages.map((m) => {
        if (m.id !== id) return m
        const next = (m.swipe ?? 0) + dir
        if (next < 0 || next >= m.swipes.length) return m
        return { ...m, swipe: next }
      }),
    })),

  editMessage: (id, text) =>
    set((s) => ({
      messages: s.messages.map((m) => {
        if (m.id !== id) return m
        const swipes = m.swipes.slice()
        swipes[m.swipe ?? 0] = text
        return { ...m, swipes }
      }),
    })),

  removeMessage: (id) => set((s) => ({ messages: s.messages.filter((m) => m.id !== id) })),

  // 回溯：只留到这条之前
  truncateFrom: (index) =>
    set((s) => ({ messages: s.messages.slice(0, Math.max(0, index)) })),

  dropTrailingAssistant: () =>
    set((s) => {
      const messages = s.messages.slice()
      while (messages.length && messages[messages.length - 1].role === 'assistant') messages.pop()
      return { messages }
    }),

  setStatus: (patch) => set((s) => ({ status: { ...s.status, ...patch } })),
  replaceStatus: (status) => set({ status: status || {} }),
  clearStatus: () => set({ status: {} }),

  setDirector: (text, turns = 1) => set({ director: { text, turns } }),
  tickDirector: () =>
    set((s) => {
      if (!s.director?.turns) return s
      const turns = s.director.turns - 1
      return { director: { text: turns > 0 ? s.director.text : '', turns } }
    }),

  setSuggestions: (suggestions) => set({ suggestions }),
  clearSuggestions: () => set({ suggestions: [] }),

  /* ---------- 对话（分支/多存档） ---------- */

  // 把当前这条存回列表
  saveActive: () => {
    const s = get()
    if (!s.messages.length) return
    const snap = { ...snapshot(s), id: s.activeId || uid() }
    set({
      activeId: snap.id,
      sessionTitle: snap.title,
      sessions: [...s.sessions.filter((x) => x.id !== snap.id), snap],
    })
  },

  switchSession: (id) => {
    const s = get()
    if (id === s.activeId) return
    s.saveActive()
    const next = get().sessions.find((x) => x.id === id)
    if (!next) return
    set({
      activeId: next.id,
      sessionTitle: next.title,
      messages: next.messages || [],
      status: next.status || {},
      suggestions: [],
      error: '',
    })
  },

  branchSession: () => {
    const s = get()
    s.saveActive()
    const now = get()
    const base = now.sessions.find((x) => x.id === now.activeId) || snapshot(now)
    const copy = {
      id: uid(),
      title: `${base.title || '对话'} · 分支`,
      messages: JSON.parse(JSON.stringify(base.messages || [])),
      status: JSON.parse(JSON.stringify(base.status || {})),
      updatedAt: Date.now(),
    }
    set({
      sessions: [...now.sessions, copy],
      activeId: copy.id,
      sessionTitle: copy.title,
      messages: copy.messages,
      status: copy.status,
      suggestions: [],
      error: '',
    })
  },

  newSession: () => {
    const s = get()
    s.saveActive()
    const now = get()
    set({
      activeId: null,
      sessionTitle: now.card?.name || '新对话',
      messages: [],
      status: {},
      suggestions: [],
      error: '',
    })
  },

  deleteSession: (id) =>
    set((s) => {
      const sessions = s.sessions.filter((x) => x.id !== id)
      if (s.activeId !== id) return { sessions }
      return { sessions, activeId: null, messages: [], status: {}, sessionTitle: '' }
    }),

  renameSession: (title) => set({ sessionTitle: title }),
}))

/* ---------- 持久化 ---------- */

const applySettings = (settings) =>
  applyTheme(settings.theme, {
    bgImage: settings.bgImage,
    bgOpacity: settings.bgOpacity,
    veil: settings.veil,
  })

let timer = null
let lastSettings = null

useStore.subscribe((state) => {
  if (state.settings !== lastSettings) {
    lastSettings = state.settings
    applySettings(state.settings)
  }
  clearTimeout(timer)
  timer = setTimeout(() => {
    try {
      const s = useStore.getState()
      // 当前这条也塞进列表里，切走再回来不会丢。
      // 还没分配 id 的新对话先不落列表，等分支/切换时 saveActive 再收进去，
      // 不然每存一次都会多出一条新的。
      const sessions =
        s.messages.length && s.activeId
          ? [...s.sessions.filter((x) => x.id !== s.activeId), snapshot(s)]
          : s.sessions
      localStorage.setItem(
        KEY,
        JSON.stringify({
          settings: s.settings,
          card: s.card,
          world: s.world,
          messages: s.messages,
          status: s.status,
          sessions,
          activeId: s.activeId,
          sessionTitle: s.sessionTitle,
          director: s.director,
        }),
      )
    } catch {
      // 存不下就算了，别把界面炸了
    }
  }, 250)
})

applySettings(useStore.getState().settings)
