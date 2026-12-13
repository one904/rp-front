// 只走 OpenAI 兼容的 /chat/completions，DeepSeek / OpenRouter / 中转站都通吃。
export async function* streamChat({
  baseURL,
  apiKey,
  model,
  messages,
  temperature = 0.95,
  maxTokens = 900,
  signal,
}) {
  const url = `${baseURL.replace(/\/+$/, '')}/chat/completions`
  const res = await fetch(url, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      temperature,
      max_tokens: maxTokens,
    }),
  })

  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(`HTTP ${res.status}：${detail.slice(0, 300) || '接口没返回内容'}`)
  }
  if (!res.body) throw new Error('这个浏览器不支持流式读取')

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''

    for (const raw of lines) {
      const line = raw.trim()
      if (!line.startsWith('data:')) continue
      const payload = line.slice(5).trim()
      if (!payload || payload === '[DONE]') continue
      try {
        const json = JSON.parse(payload)
        const delta = json.choices?.[0]?.delta?.content
        if (delta) yield delta
      } catch {
        // 半行数据，等下一块拼上
      }
    }
  }
}

// 一次性调用（不流式）：给灵感回复、总结这种小活儿用
export async function chatOnce({
  baseURL,
  apiKey,
  model,
  messages,
  temperature = 0.8,
  maxTokens = 500,
  signal,
}) {
  const res = await fetch(`${baseURL.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({ model, messages, stream: false, temperature, max_tokens: maxTokens }),
  })
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(`HTTP ${res.status}：${detail.slice(0, 200) || '接口没返回内容'}`)
  }
  const json = await res.json()
  return json.choices?.[0]?.message?.content || ''
}
