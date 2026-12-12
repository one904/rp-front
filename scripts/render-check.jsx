// 冒烟测试：不开浏览器，直接把 App 渲染成字符串，看它会不会当场炸
import React from 'react'
import { renderToString } from 'react-dom/server'
import App, { Drawer } from '../src/App.jsx'

const html = renderToString(React.createElement(App))
if (!html.includes('还没角色')) {
  console.error('渲染出来了但内容不对：', html.slice(0, 200))
  process.exit(1)
}
const drawer = renderToString(
  React.createElement(Drawer, { onClose() {}, onGo() {}, onRegenerate() {} }),
)
for (const word of ['其他功能', '角色卡', '世界书', '外观', '设置', '重新生成', '清空对话']) {
  if (!drawer.includes(word)) {
    console.error('抽屉里少东西：', word)
    process.exit(1)
  }
}
console.log('渲染 OK，长度', html.length, '抽屉', drawer.length)
