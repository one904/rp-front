// 冒烟测试：不开浏览器，直接把 App 渲染成字符串，看它会不会当场炸
import React from 'react'
import { renderToString } from 'react-dom/server'
import App from '../src/App.jsx'

const html = renderToString(React.createElement(App))
if (!html.includes('还没角色')) {
  console.error('渲染出来了但内容不对：', html.slice(0, 200))
  process.exit(1)
}
console.log('渲染 OK，长度', html.length)
