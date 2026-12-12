// 粗估 token：中日韩字符 1 字约 1 token，其余约 4 字符 1 token。
// 真要精确再换 gpt-tokenizer，v0.1 先够用。
const CJK =
  /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef\uac00-\ud7af]/

export function estimateTokens(text = '') {
  let n = 0
  for (const ch of text) n += CJK.test(ch) ? 1 : 0.25
  return Math.ceil(n)
}

export function estimateMessages(messages) {
  return messages.reduce((sum, m) => sum + estimateTokens(m.content) + 4, 0)
}
