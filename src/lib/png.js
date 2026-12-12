// 读 PNG 里的文本块。酒馆的角色卡就是把一段 JSON 塞进 PNG 的 tEXt 块里。
// 文件结构：8 字节签名，然后是一串 chunk：长度(4) 类型(4) 数据 校验码(4)
const SIG = [137, 80, 78, 71, 13, 10, 26, 10]

export function readPngTexts(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== SIG[i]) throw new Error('这不是 PNG 文件')
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const decoder = new TextDecoder('utf-8')
  const out = {}
  let offset = 8

  while (offset + 12 <= bytes.length) {
    const len = view.getUint32(offset)
    const type = decoder.decode(bytes.subarray(offset + 4, offset + 8))
    if (type === 'IEND') break
    const data = bytes.subarray(offset + 8, offset + 8 + len)

    if (type === 'tEXt') {
      const zero = data.indexOf(0)
      if (zero > 0) {
        const keyword = decoder.decode(data.subarray(0, zero))
        out[keyword] = decoder.decode(data.subarray(zero + 1))
      }
    } else if (type === 'iTXt') {
      // keyword\0 压缩标志 压缩方法 语言\0 译名\0 正文
      const zero = data.indexOf(0)
      if (zero > 0) {
        const keyword = decoder.decode(data.subarray(0, zero))
        const rest = data.subarray(zero + 3)
        const langEnd = rest.indexOf(0)
        const nameEnd = rest.indexOf(0, langEnd + 1)
        if (langEnd >= 0 && nameEnd > langEnd) {
          out[keyword] = decoder.decode(rest.subarray(nameEnd + 1))
        }
      }
    }
    offset += 12 + len
  }
  return out
}
