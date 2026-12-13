// 通用分享能力：让所有页面的右上角「···」都支持“发送给朋友 / 分享到朋友圈”
//
// 微信限制：onShareTimeline 不能指定 path，朋友圈卡片点开后是“单页模式”，
// 打开的永远是触发分享的那个页面。因此统一带 from=timeline：
// 1) 单页模式：展示首页入口预览，引导用户点底部「前往小程序」；
// 2) 进入真实小程序后：由 app.js 的 _routeTimelineHome 统一 reLaunch 到首页。

const HOME_PAGE = '/pages/chat-list/chat-list'
const SHARE_IMAGE = '/image/login_logo.jpg'
const SHARE_TITLE = '你的回声谷 · 同校 1 对 1 匿名聊天'

function isSinglePageMode(options) {
  if (!options) return false
  const scene = options.scene !== undefined ? options.scene : (options.query && options.query.scene)
  return Number(scene) === 1154
}

// 在页面 onLoad 中调用：开启分享菜单 + 标记单页模式预览
function prepare(page, options) {
  try {
    if (typeof wx.showShareMenu === 'function') {
      wx.showShareMenu({ menus: ['shareAppMessage', 'shareTimeline'], fail: () => {} })
    }
  } catch (e) {
    // 低版本基础库不支持 menus 时忽略，定义 onShareTimeline 本身也会显示入口
  }
  if (page && typeof page.setData === 'function') {
    const preview = isSinglePageMode(options)
    if (page.data.timelinePreview !== preview) {
      page.setData({ timelinePreview: preview })
    }
  }
}

// 必须同时实现 onShareAppMessage，朋友圈分享菜单才会出现
function onShareAppMessage() {
  return {
    title: SHARE_TITLE,
    path: HOME_PAGE,
    imageUrl: SHARE_IMAGE
  }
}

function onShareTimeline() {
  return {
    title: SHARE_TITLE,
    query: 'from=timeline',
    imageUrl: SHARE_IMAGE
  }
}

module.exports = {
  HOME_PAGE,
  isSinglePageMode,
  prepare,
  onShareAppMessage,
  onShareTimeline
}
