// 跑一下核心逻辑，不用浏览器：node scripts/selftest.mjs
import assert from 'node:assert'
import { readCardFromPng, normalizeCard } from '../src/lib/card.js'
import { normalizeWorld, scanWorld, isActive } from '../src/lib/worldinfo.js'
import { buildMessages, applyMacros } from '../src/lib/prompt.js'
import { estimateTokens } from '../src/lib/tokens.js'
import { extractStatus } from '../src/lib/status.js'

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  return Buffer.concat([len, Buffer.from(type, 'latin1'), data, Buffer.alloc(4)])
}

const cardJson = {
  spec: 'chara_card_v2',
  spec_version: '2.0',
  data: {
    name: '绫',
    description: '酒馆的看板娘',
    personality: '嘴硬心软',
    first_mes: '……你来啦。',
    mes_example: '{{char}}: 喝什么？',
    alternate_greetings: ['别站门口，进来。'],
    post_history_instructions: '保持短句，别写长段。',
    character_book: {
      entries: [
        { keys: ['酒馆', '吧台'], content: '吧台是深色木头做的。', enabled: true, insertion_order: 10 },
        { keys: ['钥匙'], content: '钥匙挂在后门。', enabled: true, insertion_order: 20 },
        { keys: ['永远'], content: '这条是常驻设定。', constant: true },
      ],
    },
  },
}

const payload = Buffer.concat([
  Buffer.from('chara\0', 'latin1'),
  Buffer.from(Buffer.from(JSON.stringify(cardJson)).toString('base64'), 'latin1'),
])
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', Buffer.alloc(13)),
  chunk('tEXt', payload),
  chunk('IEND', Buffer.alloc(0)),
])

const raw = await readCardFromPng({ arrayBuffer: async () => png })
assert.equal(raw.data.name, '绫', 'PNG 里的卡片应该解析出来')

const card = normalizeCard(raw)
assert.equal(card.name, '绫')
assert.equal(card.firstMes, '……你来啦。')
assert.equal(card.alternateGreetings.length, 1)
assert.ok(card.world.entries.length === 3, '卡内世界书应该带出来')

const world = normalizeWorld({
  entries: {
    0: { key: ['雨'], content: '外面在下雨。', disable: false, insertion_order: 5 },
    1: { key: ['/夜色?深/'], content: '正则命中的夜色。', disable: false },
    2: { key: ['关掉的'], content: '不该出现。', disable: true },
  },
})
assert.equal(world.entries.length, 3)
assert.ok(isActive(world.entries[1], '夜色深了'), '正则关键词应该激活')
assert.ok(!isActive(world.entries[2], '关掉的那条'), 'disable 的条目不激活')

const hits = scanWorld(world, '外面在下雨，夜色深了')
assert.deepEqual(
  hits.map((e) => e.content),
  ['外面在下雨。', '正则命中的夜色。'],
  '只注入命中的条目，按顺序排',
)

assert.equal(applyMacros('{{char}} 看着 {{user}}', { char: '绫', user: '我' }), '绫 看着 我')
assert.ok(estimateTokens('你好呀') >= 3)
assert.ok(estimateTokens('hello world') < 5)

const built = buildMessages({
  card,
  world,
  messages: [
    { role: 'assistant', swipes: ['……你来啦。'], swipe: 0 },
    { role: 'user', swipes: ['今天吧台还开吗？'], swipe: 0 },
  ],
  settings: { userName: '我', contextBudget: 2000 },
})
assert.equal(built.messages[0].role, 'system')
assert.ok(built.messages[0].content.includes('酒馆的看板娘'))
assert.ok(!built.messages[0].content.includes('钥匙挂在后门'), '没提到的词条不该进上下文')
assert.equal(built.messages.at(-1).content, '保持短句，别写长段。')
assert.equal(built.messages.at(-2).content, '今天吧台还开吗？')

const tight = buildMessages({
  card,
  world,
  messages: Array.from({ length: 40 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user',
    swipes: [`这是第 ${i} 条还算长一点的消息，用来把上下文挤爆。`],
    swipe: 0,
  })),
  settings: { userName: '我', contextBudget: 900 },
})
assert.ok(tight.messages.length < 42, '超出预算应该裁掉旧消息')
assert.ok(tight.messages.at(-2).content.includes('第 39 条'), '保留最新的消息')

// 状态块
const withStatus = '她抬眼看你。\n```status\n{"time":"夜晚 23:41","place":"酒馆吧台","char":"微醺"}\n```'
const parsed = extractStatus(withStatus)
assert.equal(parsed.clean, '她抬眼看你。', '状态块要从正文里剥掉')
assert.equal(parsed.status.time, '夜晚 23:41')
assert.equal(parsed.status.char, '微醺')
assert.equal(extractStatus('```status\n{"time":"夜晚"}\n```\n后面还有正文').status, null, '不在结尾的块不算状态')
assert.equal(extractStatus('```status\n{坏掉的\n```').status, null, '坏 JSON 不能崩')

// 状态和导演提示要进 system，但正文里不能带着状态块
const injected = buildMessages({
  card,
  world,
  messages: [
    { role: 'assistant', swipes: [withStatus], swipe: 0 },
    { role: 'user', swipes: ['嗯'], swipe: 0 },
  ],
  settings: { userName: '我', contextBudget: 2000, statusBar: true },
  status: { time: '夜晚 23:41', place: '酒馆吧台' },
  director: { text: '让她先开口问你为什么迟到', turns: 2 },
})
assert.ok(injected.messages[0].content.includes('【当前状态】'))
assert.ok(injected.messages[0].content.includes('导演提示'))
assert.ok(!injected.messages[1].content.includes('```status'), '历史消息里的状态块要剥掉')

console.log('全部通过 ✓')
