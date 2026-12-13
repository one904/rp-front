// store 里的多版本逻辑，不开浏览器也能测：node scripts/store-test.mjs
import './fake-env.js'
import assert from 'node:assert'
import { useStore } from '../src/store.js'
import { normalizeCard } from '../src/lib/card.js'

const store = () => useStore.getState()

store().importCard(
  normalizeCard({
    name: '绫',
    first_mes: '……你来啦。',
    alternate_greetings: ['别站门口。'],
  }),
)

assert.equal(store().messages.length, 0)

store().startChat(1)
assert.equal(store().messages.length, 1)
assert.equal(store().messages[0].swipes[0], '别站门口。')

store().addUser('今天下雨了')
assert.equal(store().messages.length, 2)

store().beginAssistant()
assert.equal(store().streaming, true)
store().appendDelta('嗯，')
store().appendDelta('我看到了。')
store().endStreaming()

const replyId = store().messages[2].id
assert.equal(store().messages[2].swipes.length, 1)
assert.equal(store().messages[2].swipes[0], '嗯，我看到了。')
assert.equal(store().streamId, null)

// 换一版：同一条消息多一个版本
store().beginSwipe(replyId)
assert.equal(store().messages[2].swipes.length, 2)
assert.equal(store().messages[2].swipe, 1)
store().appendDelta('窗没关，')
store().appendDelta('进来坐。')
store().endStreaming()
assert.deepEqual(store().messages[2].swipes, ['嗯，我看到了。', '窗没关，进来坐。'])

// 翻回上一版
store().swipe(replyId, -1)
assert.equal(store().messages[2].swipe, 0)
assert.equal(store().messages[2].swipes[store().messages[2].swipe], '嗯，我看到了。')
store().swipe(replyId, 1)
assert.equal(store().messages[2].swipe, 1)

// 只往流式目标里写，不会串到别的消息
store().beginSwipe(store().messages[0].id)
store().appendDelta('门口风大。')
store().endStreaming()
assert.equal(store().messages[0].swipes.length, 2)
assert.equal(store().messages[2].swipes.length, 2, '别的消息不该多出版本')

// 删掉就没了
store().removeMessage(replyId)
assert.equal(store().messages.length, 2)

// 回溯
store().truncateFrom(1)
assert.equal(store().messages.length, 1)

// 状态栏：逐字段合并
store().replaceStatus({ time: '夜晚' })
store().setStatus({ place: '吧台' })
assert.deepEqual(store().status, { time: '夜晚', place: '吧台' })
store().clearStatus()
assert.deepEqual(store().status, {})

// 导演：轮数用完自动清空
store().setDirector('让她先开口', 2)
assert.equal(store().director.turns, 2)
store().tickDirector()
assert.equal(store().director.turns, 1)
store().tickDirector()
assert.equal(store().director.turns, 0)
assert.equal(store().director.text, '')

// 分支：复制当前这条，互不影响
store().startChat(0)
store().addUser('今天下雨了')
store().saveActive()
const firstId = store().activeId
assert.ok(firstId, '存过之后应该有个 id')

store().branchSession()
assert.equal(store().sessions.length, 2, '分支后应该有两条存档')
assert.notEqual(store().activeId, firstId)
assert.equal(store().messages.length, 2)
store().addUser('分支里多说一句')
assert.equal(store().messages.length, 3)

// 切回原来的线，内容没被污染
store().switchSession(firstId)
assert.equal(store().messages.length, 2)
assert.equal(store().activeId, firstId)

store().deleteSession(firstId)
assert.equal(store().sessions.length, 1)

console.log('store 多版本逻辑 ✓')
