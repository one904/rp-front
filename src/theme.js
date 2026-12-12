// 主题 = 一组 CSS 变量。想加新皮肤，往 PRESETS 里塞一条就行。
export const FONTS = [
  {
    id: 'sans',
    name: '无衬线',
    value: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", sans-serif',
  },
  {
    id: 'serif',
    name: '衬线',
    value: '"Songti SC", "Noto Serif CJK SC", "Source Han Serif SC", Georgia, serif',
  },
  {
    id: 'mono',
    name: '等宽',
    value: 'ui-monospace, SFMono-Regular, Menlo, "Noto Sans Mono", monospace',
  },
]

const SANS = FONTS[0].value
const SERIF = FONTS[1].value
const MONO = FONTS[2].value

export const PRESETS = [
  {
    id: 'paper',
    name: '纸页',
    note: '米白衬线，像旧书信',
    vars: {
      '--bg': '#f3ede2',
      '--panel': '#efe7d9',
      '--line': '#ddd2bf',
      '--text': '#33291f',
      '--dim': '#9b8e7c',
      '--accent': '#5b4a34',
      '--accent-ink': '#f6f1e7',
      '--them': 'transparent',
      '--me': 'transparent',
      '--border': 'transparent',
      '--radius': '2px',
      '--fs': '14.5px',
      '--lh': '2.05',
      '--font': SERIF,
    },
  },
  {
    id: 'radio',
    name: '深夜电台',
    note: '冷白等宽，扫描线',
    vars: {
      '--bg': '#05060a',
      '--panel': '#080c12',
      '--line': '#16202a',
      '--text': '#c9d6df',
      '--dim': '#4d5a68',
      '--accent': '#22d3ee',
      '--accent-ink': '#031216',
      '--them': '#080c12',
      '--me': '#0c1118',
      '--border': '#1b2833',
      '--radius': '0px',
      '--fs': '13px',
      '--lh': '1.8',
      '--font': MONO,
    },
  },
  {
    id: 'mint',
    name: '薄荷雾岛',
    note: '雾岛白绿，薄荷嫩叶',
    vars: {
      '--bg': '#eaf6e8',
      '--panel': '#f7fbf6',
      '--line': '#d5ebdc',
      '--text': '#2e4a42',
      '--dim': '#6e8c82',
      '--accent': '#536f65',
      '--accent-ink': '#f2faf5',
      '--them': '#ffffff',
      '--me': '#c1e4d2',
      '--border': '#c1e4d2',
      '--radius': '18px',
      '--fs': '14.5px',
      '--lh': '1.85',
      '--font': SANS,
    },
  },
  {
    id: 'haze',
    name: '雾霭',
    note: '冷灰蓝与奶油白',
    vars: {
      '--bg': '#fdf9ee',
      '--panel': '#ffffff',
      '--line': '#dddcd6',
      '--text': '#3c4148',
      '--dim': '#8a9099',
      '--accent': '#7d8b9c',
      '--accent-ink': '#ffffff',
      '--them': '#ffffff',
      '--me': '#dbddda',
      '--border': '#b6c2cf',
      '--radius': '14px',
      '--fs': '14.5px',
      '--lh': '1.85',
      '--font': SANS,
    },
  },
  {
    id: 'ins',
    name: '素白',
    note: '干净的白，像私信',
    vars: {
      '--bg': '#fbfbfb',
      '--panel': '#f2f2f2',
      '--line': '#ededed',
      '--text': '#1b1b1b',
      '--dim': '#8e8e8e',
      '--accent': '#1b1b1b',
      '--accent-ink': '#ffffff',
      '--them': '#f2f2f2',
      '--me': '#1b1b1b',
      '--me-text': '#ffffff',
      '--border': 'transparent',
      '--radius': '20px',
      '--fs': '15px',
      '--lh': '1.6',
      '--font': SANS,
    },
  },
  {
    id: 'deep',
    name: '深海',
    note: '深蓝玻璃，微弱发光',
    vars: {
      '--bg': 'radial-gradient(120% 80% at 20% 0%, #10263a 0%, #0a1622 45%, #060d15 100%)',
      '--panel': 'rgba(125,211,252,.06)',
      '--line': 'rgba(125,211,252,.14)',
      '--text': '#dfeaf4',
      '--dim': '#6b8398',
      '--accent': '#7dd3fc',
      '--accent-ink': '#04141f',
      '--them': 'rgba(125,211,252,.07)',
      '--me': '#1c4b6b',
      '--border': 'rgba(125,211,252,.2)',
      '--radius': '14px',
      '--fs': '14.5px',
      '--lh': '1.85',
      '--font': SANS,
    },
  },
  {
    id: 'warm',
    name: '暖夜',
    note: '深棕橘黄，很黏人',
    vars: {
      '--bg': 'linear-gradient(#1a120e, #0e0907)',
      '--panel': '#241813',
      '--line': '#2a1c15',
      '--text': '#f2e4d8',
      '--dim': '#8d7668',
      '--accent': '#ffb37b',
      '--accent-ink': '#2a1405',
      '--them': '#241813',
      '--me': '#4a2c1c',
      '--border': '#2f2018',
      '--radius': '20px',
      '--fs': '14.5px',
      '--lh': '1.8',
      '--font': SANS,
    },
  },
]

export const EDITABLE = [
  { key: '--bg', label: '背景' },
  { key: '--panel', label: '面板' },
  { key: '--line', label: '分割线' },
  { key: '--text', label: '文字' },
  { key: '--dim', label: '次要文字' },
  { key: '--accent', label: '强调色' },
  { key: '--them', label: '对方气泡' },
  { key: '--me', label: '自己气泡' },
  { key: '--border', label: '气泡描边' },
]

export function getPreset(id) {
  return PRESETS.find((p) => p.id === id) || PRESETS[0]
}

export function fontIdOf(value) {
  return FONTS.find((f) => f.value === value)?.id || 'sans'
}

// 给颜色输入框用的值：渐变/透明这种没法用取色器改，给个近似色兜底
export function toHex(value, fallback = '#888888') {
  if (/^#[0-9a-f]{6}$/i.test(value || '')) return value
  if (/^#[0-9a-f]{3}$/i.test(value || '')) {
    const [r, g, b] = value.slice(1)
    return `#${r}${r}${g}${g}${b}${b}`
  }
  return fallback
}

export function applyTheme(theme, opts = {}) {
  if (typeof document === 'undefined') return
  const { bgImage = '', bgOpacity = 0.55, veil = 0.35 } = opts
  const root = document.documentElement
  for (const [key, value] of Object.entries(theme?.vars || {})) {
    root.style.setProperty(key, value)
  }
  root.dataset.theme = theme?.id || 'custom'
  root.style.setProperty('--bg-image', bgImage ? `url("${bgImage}")` : 'none')
  root.style.setProperty('--bg-opacity', String(bgOpacity))
  // 没图的时候别压暗，不然整块界面都是灰的
  root.style.setProperty('--veil', bgImage ? String(veil) : '0')
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', toHex(theme?.vars?.['--bg'], '#0d1117'))
}
