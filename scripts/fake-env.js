// node 里跑 store 之前先补两个浏览器全局，不然模块一加载就炸
const memory = new Map()

globalThis.localStorage = {
  getItem: (key) => (memory.has(key) ? memory.get(key) : null),
  setItem: (key, value) => memory.set(key, String(value)),
  removeItem: (key) => memory.delete(key),
  clear: () => memory.clear(),
}

globalThis.document = {
  documentElement: { style: { setProperty() {} }, dataset: {} },
  querySelector: () => null,
}
