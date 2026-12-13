# RP Front

自己写的 RP 前端，v0.1。目标不是重新做一个酒馆，是把 RP 真正需要的三件事做对：
**角色卡、世界书、多版本回复**。

线上地址：<https://one904.github.io/rp-front/>（源码仓库 [one904/rp-front](https://github.com/one904/rp-front)）

技术栈：Vite + React + Zustand，纯前端，只调 OpenAI 兼容接口。

## 跑起来

```bash
cd rp-front
npm install
npm run dev
```

浏览器开 `http://localhost:5173`。
手机上要在同一局域网时用 `npm run dev -- --host` 打印出来的那个 Network 地址。
正式用就 `npm run build`，把 `dist/` 丢到静态托管（Vercel / Netlify / 自己 VPS 都行），
必须是 **HTTPS** 或者 localhost，浏览器才肯让你把 PWA 装到桌面。

跑一下核心逻辑的自测：

```bash
node scripts/selftest.mjs
node scripts/store-test.mjs
```

再开一个不开浏览器的冒烟测试，确认界面不会白屏：

```bash
npx esbuild scripts/render-check.jsx --bundle --platform=node --format=cjs --jsx=automatic --outfile=/tmp/ssr.cjs
node /tmp/ssr.cjs
```

## 怎么用

1. 设置页填 Base URL、API Key、模型名（DeepSeek / OpenRouter / 中转站都行）
2. 角色卡页导入 SillyTavern 的 PNG 卡（也吃 JSON）
3. 选一段开场白，开始聊
4. 世界书页导入世界书 JSON，关键词命中了才会自动进上下文

## 目录和阅读顺序

| 文件 | 干什么 | 先看哪个 |
| --- | --- | --- |
| `src/lib/png.js` | 手撕 PNG chunk，把 tEXt 里的文本拿出来 | 想懂卡是怎么塞的 |
| `src/lib/card.js` | 解 base64、兼容 V1/V2/V3、归一成统一字段 | **推荐从这里开始** |
| `src/lib/worldinfo.js` | 世界书归一化 + 关键词/正则/常驻判定 | 第二天看 |
| `src/lib/tokens.js` | 粗估 token | 一行 |
| `src/lib/status.js` | 状态栏：从回复尾巴里抠 JSON、再拼回 prompt | 想知道状态栏怎么来的 |
| `src/lib/prompt.js` | 拼 system：指令 → 角色设定 → 世界书 → 示例 → 历史 → 后置指令 | **核心，重点看** |
| `src/lib/api.js` | SSE 流式解析 | 想知道打字机效果怎么来 |
| `src/theme.js` | 六套皮肤 + 自定义颜色 + 应用变量 | **想加皮肤看这里** |
| `src/lib/image.js` | 背景图先缩再存 | 一眼 |
| `src/store.js` | 状态 + localStorage 持久化 + swipe 逻辑 | 看交互怎么存 |
| `src/App.jsx` | 四个页面，一个文件装完 | 最后看 |

`src/lib/prompt.js` 里 `buildMessages()` 是整个项目的心脏。
RP 好不好用，八成看这段拼得好不好——角色设定给多了模型抢戏，给少了人设糊。

## 已经做好的

- 角色卡：V1/V2/V3、PNG 的 `chara` 和 `ccv3` 块、Latin-1 老卡兜底、卡内世界书
- 多开场白选择
- 世界书：关键词 / `/正则/`、secondary_keys 选择性触发、constant 常驻、禁用开关、插入顺序
- 流式输出 + 随时停止
- 多版本回复：每条回复都能点 ↻ 重新生成成新版本，‹ › 翻看之前写过的
- 消息编辑、删除、重新生成
- 上下文预算裁剪（超了就丢最早的）
- 全量本地保存，刷新不丢
- PWA manifest + Service Worker（断网能打开）
- 主题系统：七套预设皮肤一键切，任意颜色自己调，可存背景图，主题能导出/导入 JSON
- 气泡自定义 CSS：外观页直接写样式，跟主题一起导出
- 状态栏：每轮回复结尾吐一个 `status` 块，自动抽成顶上的一条，点了能手改
- 导演模式：偷偷告诉模型下一轮往哪走，可设持续轮数，用完自动关
- 灵感回复：输入框左边的 ✦，让模型给三条"你可以接的话"，点一下填进输入框
- 回溯：每条消息都能回溯到那里，下面的删掉、内容放回输入框
- 分支 / 多存档：把当前对话复制成另一条线，侧边栏里随时切换

## 还没做（按建议顺序）

1. 世界书按 `depth` 插进对话中间（现在是整块塞 system，位置不精确，感情戏多的卡会受影响）
2. 角色卡导出（写回 PNG，`lib/png.js` 里得加一个写 tEXt 的函数）
3. 聊天记录导出 / 导入 JSON（存档现在只在 localStorage 里）
4. Markdown 渲染（`react-markdown`），现在只处理了换行
5. 用户人设卡（persona），现在只有 `{{user}}` 一个名字
6. 摘要记忆：长对话超过预算时，别硬丢，先总结前文
7. 群聊 / 多角色同场
8. 状态栏的自定义组件 / 属性数值玩法

## 主题怎么加

皮肤就是一组 CSS 变量，不碰样式表。往 `src/theme.js` 的 `PRESETS` 里加一条：

```js
{
  id: 'mint',
  name: '薄荷雾岛',
  note: '雾岛白绿，薄荷嫩叶',
  vars: { '--bg': '#eaf6e8', '--text': '#2e4a42', /* ... */ },
}
```

变量清单在 `src/styles.css` 顶部那段 `:root`。少写一个不会崩，只是那处会用默认值。
在「外观」页调完颜色可以点导出，把 JSON 发我，我直接塞成内置皮肤。

## 部署

跟 `between-us` 一个路子：`main` 放源码，`gh-pages` 放构建产物，GitHub Pages 指向 `gh-pages`。
所以页面是纯静态的，跟任何一台机器跑不跑没关系。

```bash
bash /root/workspace/deploy/deploy-rp-front.sh "改了什么"
```

脚本做的事：`VITE_BASE=/rp-front/ vite build` → 丢进 `gh-pages` 强推 → 源码提交到 `main`。
推完等半分钟 Pages 重新构建，刷新就生效。手机上记得先把它加到主屏，更新后打开会自动拿新的。

注意 `base`：本地开发不用管，构建到子路径必须带 `VITE_BASE`，不然 assets 会 404。

## 几个坑

- **CORS**：直接调第三方接口时，浏览器可能被拦。要么用支持跨域的中转，要么在 Vite 里加 `server.proxy`。
- **API Key 存在 localStorage**，是本机明文。别在公开的部署环境里填自己的 key。
- **PNG 卡解析不看 CRC**，只认 chunk 结构。绝大多数卡没问题，坏文件会直接抛错。
- 世界书正则如果写的是 `/xxx/` 但里面有 `/`，现在按最后一个 `/` 切，复杂正则会切错，以后要换成更稳的解析。
