// pages/chat-list/chat-list.js
// 首页：圣诞树留言箱入口 + 四所学校入口

const SCHOOLS = [
  { name: '山东技师学院' },
  { name: '山东力明科技职业学院' },
  { name: '山东医药技师学院' },
  { name: '泰安技师学院' }
]

const timelineShare = require('../../utils/timeline-share')

Page({
  data: {
    userInfo: {},
    schools: SCHOOLS
  },

  onShareAppMessage: timelineShare.onShareAppMessage,
  onShareTimeline: timelineShare.onShareTimeline,

  // 朋友圈卡片只能带 query 给首页：有 treeCode/scene 直接送圣诞树页
  onLoad(options) {
    timelineShare.prepare(this, options)
    const app = getApp()
    if (app && app._routeXmasEntry) app._routeXmasEntry(options)
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0 })
    }

    const app = getApp()
    const userInfo = (app.ensureLocalUser && app.ensureLocalUser()) ||
      wx.getStorageSync('user_info') || {}
    this.setData({ userInfo })

    if (app.ensureRegisteredUser) {
      app.ensureRegisteredUser()
    }
  },

  onGoChristmas() {
    wx.navigateTo({
      url: '/pages/christmas/index',
      fail: (e) => console.error('打开圣诞树失败:', e)
    })
  },

  onSchoolTap(e) {
    const name = e.currentTarget.dataset.name
    if (!name) return
    wx.navigateTo({
      url: `/pages/school-match/index?name=${encodeURIComponent(name)}`,
      fail: (e) => console.error('打开学校页失败:', e)
    })
  }
})
