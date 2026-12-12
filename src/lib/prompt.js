import { estimateTokens } from './tokens.js'
import { scanWorld, formatWorld } from './worldinfo.js'

// 宏替换：{{char}} {{user}} {{newline}} {{random:a,b,c}}
export function applyMacros(text, ctx) {
  if (!text) return ''
  return text
    .replace(/\{\{char\}\}/gi, ctx.char)
    .replace(/\{\{user\}\}/gi, ctx.user)
    .replace(/\{\{newline\}\}/gi, '\n')
    .replace(/\{\{random:([^}]+)\}\}/gi, (_, list) => {
      const items = list.split(',').map((s) => s.trim()).filter(Boolean)
      return items.length ? items[Math.floor(Math.random() * items.length)] : ''
    })
}

const DEFAULT_INSTRUCTION = `你现在就是 {{char}}，只写 {{char}} 的下一段回复。
第一人称或贴合角色卡视角；不要替 {{user}} 说话，不要替 {{user}} 决定要做的事；
不复述前文，不写「作为 AI」这类出戏句子；动作和对话都要，长度自然，一次别写太长。`

function definitionBlock(card, ctx) {
  const lines = [
    card.description && `外貌与背景：\n${card.description}`,
    card.personality && `性格：${card.personality}`,
    card.scenario && `当前场景：${card.scenario}`,
  ].filter(Boolean)
  if (!lines.length) return ''
  return `【角色设定：${card.name}】\n${applyMacros(lines.join('\n\n'), ctx)}`
}

function trimHistory(history, budget) {
  const kept = []
  let used = 0
  for (let i = history.length - 1; i >= 0; i--) {
    const cost = estimateTokens(history[i].content) + 4
    if (used + cost > budget && kept.length) break
    kept.unshift(history[i])
    used += cost
  }
  return kept
}

export function buildMessages({ card, world, messages, settings, userName }) {
  const ctx = { char: card?.name || '角色', user: userName || settings.userName || 'User' }
  const head = []

  const instruction = card?.systemPrompt
    ? applyMacros(card.systemPrompt, ctx)
    : applyMacros(DEFAULT_INSTRUCTION, ctx)
  head.push(instruction)

  if (card) {
    const def = definitionBlock(card, ctx)
    if (def) head.push(def)
  }

  // 世界书只扫描最近几条，关键词命中才注入
  const recent = messages.slice(-6).map((m) => currentText(m)).join('\n')
  const hits = world ? scanWorld(world, `${recent}\n${ctx.user}`) : []
  const worldText = formatWorld(hits)
  if (worldText) head.push(`【世界设定】\n${applyMacros(worldText, ctx)}`)

  if (card?.mesExample) {
    head.push(`【对话示例（模仿语气，不要照抄情节）】\n${applyMacros(card.mesExample, ctx)}`)
  }

  const system = { role: 'system', content: head.join('\n\n') }
  const history = messages
    .map((m) => ({ role: m.role, content: currentText(m) }))
    .filter((m) => m.content && m.content.trim())

  const budget = Math.max(256, (settings.contextBudget || 6000) - estimateTokens(system.content) - 200)
  const kept = trimHistory(history, budget)

  const out = [system, ...kept]
  if (card?.postHistory) {
    out.push({ role: 'system', content: applyMacros(card.postHistory, ctx) })
  }
  return { messages: out, worldHits: hits, systemTokens: estimateTokens(system.content) }
}

export function currentText(msg) {
  if (!msg) return ''
  return msg.swipes?.[msg.swipe ?? 0] ?? msg.content ?? ''
}
