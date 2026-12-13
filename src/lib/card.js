import { readPngTexts } from './png.js'
import { normalizeWorld } from './worldinfo.js'

function base64ToBytes(b64) {
  const bin = atob(b64.replace(/\s/g, ''))
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

// 卡片内容先按 UTF-8 解，解出乱码（某些老卡是 Latin-1 存的）就退回 Latin-1
export function decodeCardText(text) {
  const bytes = base64ToBytes(text)
  const utf8 = new TextDecoder('utf-8').decode(bytes)
  if (!utf8.includes('\uFFFD')) return JSON.parse(utf8)
  const latin = Array.from(bytes, (b) => String.fromCharCode(b)).join('')
  try {
    return JSON.parse(latin)
  } catch {
    return JSON.parse(utf8)
  }
}

// 从 PNG 里拿出原始卡片对象
export async function readCardFromPng(file) {
  const buffer = await file.arrayBuffer()
  const texts = readPngTexts(buffer)
  const payload = texts.chara || texts.ccv3 || texts.Chara
  if (!payload) throw new Error('这张 PNG 里没有角色卡数据（找不到 chara 块）')
  return decodeCardText(payload)
}

// v1 的字段在顶层，v2/v3 包了一层 data
// 既能吃原始卡片，也能吃已经归一化过的对象（重复调用不会把字段洗掉）
export function normalizeCard(raw) {
  const src = raw && typeof raw.data === 'object' ? raw.data : raw || {}
  const greetings = src.alternate_greetings || src.alternateGreetings || []
  return {
    name: src.name || '未命名角色',
    description: src.description || '',
    personality: src.personality || '',
    scenario: src.scenario || '',
    firstMes: src.first_mes || src.first_message || src.firstMes || '',
    mesExample: src.mes_example || src.mesExample || '（空）',
    systemPrompt: src.system_prompt || src.systemPrompt || '',
    postHistory: src.post_history_instructions || src.postHistory || '',
    alternateGreetings: Array.isArray(greetings) ? greetings : [],
    tags: Array.isArray(src.tags) ? src.tags : [],
    creator: src.creator || '',
    version: src.character_version || src.version || '',
    creatorNotes: src.creator_notes || src.creatorNotes || '',
    worldName: src.extensions?.world || src.worldName || '',
    world: src.character_book
      ? normalizeWorld(src.character_book, src.name || '内嵌世界书')
      : src.world || null,
    raw: raw?.raw || raw,
  }
}

export function cardGreetings(card) {
  const list = [card.firstMes, ...(card.alternateGreetings || [])].filter(Boolean)
  return list.length ? list : ['（这个角色卡没有开场白）']
}
