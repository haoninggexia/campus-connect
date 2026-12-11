// pages/chat-list/chat-list.js
// 首页：从已注册用户中直接匹配

Page({
  data: {
    userInfo: {},
    loadingMatch: false
  },

  // 朋友圈卡片只能带 query 给首页：有 treeCode/scene 直接送圣诞树页
  onLoad(options) {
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

  openRoom(roomId) {
    if (!roomId || this._navigateTimer) return

    this._navigateTimer = setTimeout(() => {
      this._navigateTimer = null
    }, 1500)

    wx.navigateTo({
      url: `/pages/chat-room/chat-room?roomId=${roomId}&isCreator=true`
    })
  },

  async onMatch() {
    if (this.data.loadingMatch) return
    this.setData({ loadingMatch: true })

    try {
      const res = await wx.cloud.callFunction({
        name: 'matchRoom',
        data: {
          action: 'find',
          userInfo: this.data.userInfo
        }
      })
      const result = res.result || {}

      if (result.code === 0 && result.data && result.data.roomId) {
        wx.showToast({ title: '匹配成功', icon: 'success' })
        this.openRoom(result.data.roomId)
      } else {
        wx.showToast({ title: result.msg || '匹配失败', icon: 'none', duration: 2500 })
      }
    } catch (e) {
      console.error('匹配失败:', e)
      wx.showToast({ title: '网络异常，请稍后再试', icon: 'none' })
    } finally {
      this.setData({ loadingMatch: false })
    }
  }
})
