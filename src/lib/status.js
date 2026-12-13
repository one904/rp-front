// 状态栏：让模型在每轮结尾吐一个 ```status {json}``` 块，我们把它抽出来单独显示。
// 抽出来的状态会当成 system 上下文再喂回去，模型就知道现在几点了。
export const STATUS_FIELDS = [
  { key: 'time', label: '时间' },
  { key: 'place', label: '地点' },
  { key: 'weather', label: '天气' },
  { key: 'scene', label: '场景' },
  { key: 'char', label: '她的状态' },
  { key: 'user', label: '你的状态' },
  { key: 'quest', label: '待办' },
]

const FENCE = /```[a-zA-Z\u4e00-\u9fa5]*\s*\n([\s\S]*?)```/g

// 只认结尾那个块，免得把正文里的代码块当状态
export function extractStatus(text = '') {
  if (!text || !text.includes('```')) return { clean: text, status: null }

  let last = null
  let match
  FENCE.lastIndex = 0
  while ((match = FENCE.exec(text))) {
    last = { body: match[1], raw: match[0] }
  }
  if (!last) return { clean: text, status: null }
  if (!text.trimEnd().endsWith(last.raw.trimEnd())) return { clean: text, status: null }

  let parsed
  try {
    parsed = JSON.parse(last.body.trim())
  } catch {
    return { clean: text, status: null }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { clean: text, status: null }
  }

  const status = {}
  for (const field of STATUS_FIELDS) {
    const value = parsed[field.key]
    if (value !== undefined && value !== null && String(value).trim()) {
      status[field.key] = String(value).trim()
    }
  }
  if (!Object.keys(status).length) return { clean: text, status: null }

  return { clean: text.replace(last.raw, '').trimEnd(), status }
}

export function stripStatus(text = '') {
  return extractStatus(text).clean
}

export function hasStatus(status) {
  return !!status && STATUS_FIELDS.some((f) => status[f.key])
}

export function formatStatus(status = {}) {
  return STATUS_FIELDS.filter((f) => status[f.key])
    .map((f) => `${f.label}：${status[f.key]}`)
    .join('\n')
}

export const STATUS_INSTRUCTION = `每轮回复的最后，另起一行输出一个状态块，格式严格如下（JSON 一行写完，不要解释）：
\`\`\`status
{"time":"夜晚 23:41","place":"酒馆吧台","weather":"小雨","scene":"灯调暗了","char":"微醺，靠着吧台","user":"外套湿了","quest":"把伞还回去"}
你也可以增删字段，但 time/place 尽量每轮都更新。状态要跟着剧情真实变化，不要不动。`
