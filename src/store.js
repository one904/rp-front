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
}

function loadSaved() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {}
  } catch {
    return {}
  }
}

const saved = loadSaved()

export const useStore = create((set, get) => ({
  settings: { ...defaultSettings, ...(saved.settings || {}) },
  card: saved.card || null,
  world: saved.world || null,
  messages: saved.messages || [],
  streaming: false,
  error: '',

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

  importCard: (raw) => {
    const card = normalizeCard(raw)
    set({ card, world: card.world || null, messages: [], error: '' })
  },

  setWorld: (world) => set({ world }),

  startChat: (greeting = 0) => {
    const { card } = get()
    if (!card) return
    const text = [card.firstMes, ...(card.alternateGreetings || [])].filter(Boolean)[greeting] || ''
    set({ messages: [{ id: uid(), role: 'assistant', swipes: [text], swipe: 0 }], error: '' })
  },

  clearChat: () => set({ messages: [] }),

  addUser: (text) =>
    set((s) => ({
      messages: [...s.messages, { id: uid(), role: 'user', swipes: [text], swipe: 0 }],
    })),

  beginAssistant: () =>
    set((s) => ({
      messages: [...s.messages, { id: uid(), role: 'assistant', swipes: [''], swipe: 0 }],
      streaming: true,
      error: '',
    })),

  appendDelta: (delta) =>
    set((s) => {
      if (!s.messages.length) return s
      const messages = s.messages.slice()
      const last = messages[messages.length - 1]
      if (last.role !== 'assistant') return s
      const swipes = last.swipes.slice()
      swipes[last.swipe] = (swipes[last.swipe] || '') + delta
      messages[messages.length - 1] = { ...last, swipes }
      return { messages }
    }),

  endStreaming: () => set({ streaming: false }),

  setError: (error) => set({ error, streaming: false }),

  swipe: (id, dir) =>
    set((s) => ({
      messages: s.messages.map((m) => {
        if (m.id !== id) return m
        const next = (m.swipe ?? 0) + dir
        if (next < 0 || next >= m.swipes.length) return m
        return { ...m, swipe: next }
      }),
    })),

  addSwipe: (id, text) =>
    set((s) => ({
      messages: s.messages.map((m) =>
        m.id === id ? { ...m, swipes: [...m.swipes, text], swipe: m.swipes.length } : m,
      ),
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

  dropTrailingAssistant: () =>
    set((s) => {
      const messages = s.messages.slice()
      while (messages.length && messages[messages.length - 1].role === 'assistant') messages.pop()
      return { messages }
    }),
}))

// 任何改动都存本地，防手滑丢对话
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
      localStorage.setItem(
        KEY,
        JSON.stringify({
          settings: state.settings,
          card: state.card,
          world: state.world,
          messages: state.messages,
        }),
      )
    } catch {
      // 存不下就算了，别把界面炸了
    }
  }, 250)
})

applySettings(useStore.getState().settings)
