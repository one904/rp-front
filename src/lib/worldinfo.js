// 世界书：平时不占上下文，只有关键词在最近对话里出现才注入。
// ST 的 entries 可能是数组，也可能是 {"0": {...}} 这种对象。

const POSITION = {
  0: 'before_char',
  1: 'after_char',
  2: 'before_an',
  3: 'after_an',
  4: 'at_depth',
}

export function normalizeWorld(json, fallbackName = '') {
  if (!json) return { name: fallbackName, entries: [] }
  const source = json.entries || json.entries_global || {}
  const list = Array.isArray(source) ? source : Object.values(source)
  const entries = list
    .filter((e) => e && typeof e === 'object')
    .map((e, i) => {
      const secondary = e.secondary_keys || e.keysecondary || []
      const pos = e.position
      return {
        id: e.uid ?? e.id ?? i,
        comment: e.comment || e.name || '',
        keys: (e.keys || e.key || []).filter(Boolean),
        secondaryKeys: secondary.filter(Boolean),
        content: e.content || '',
        enabled: e.enabled !== undefined ? !!e.enabled : !e.disable,
        constant: !!e.constant,
        selective: e.selective !== undefined ? !!e.selective : secondary.length > 0,
        order: e.insertion_order ?? e.order ?? 100,
        depth: e.depth ?? 4,
        position: typeof pos === 'number' ? POSITION[pos] || 'after_char' : pos || 'after_char',
        probability: e.probability ?? 100,
      }
    })
  return { name: json.name || json.originalData?.name || fallbackName, entries }
}

// 支持 /正则/ 写法和普通关键词
function keyRegex(key) {
  if (key.length > 2 && key.startsWith('/')) {
    const end = key.lastIndexOf('/')
    if (end > 0) {
      try {
        return new RegExp(key.slice(1, end), key.slice(end + 1) || 'i')
      } catch {
        return null
      }
    }
  }
  return null
}

export function isActive(entry, haystack) {
  if (!entry.enabled) return false
  if (entry.constant) return true
  if (!entry.keys.length) return false
  const lower = haystack.toLowerCase()
  const hit = entry.keys.some((key) => {
    const re = keyRegex(key)
    return re ? re.test(haystack) : lower.includes(key.toLowerCase())
  })
  if (!hit) return false
  if (entry.selective && entry.secondaryKeys.length) {
    return entry.secondaryKeys.some((key) => lower.includes(key.toLowerCase()))
  }
  return true
}

export function scanWorld(world, haystack) {
  if (!world?.entries?.length) return []
  return world.entries.filter((e) => isActive(e, haystack)).sort((a, b) => a.order - b.order)
}

export function formatWorld(entries) {
  return entries
    .map((e) => e.content.trim())
    .filter(Boolean)
    .join('\n\n')
}
