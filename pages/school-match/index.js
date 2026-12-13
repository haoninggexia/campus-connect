// pages/school-match/index.js
// 按学校注册 + 同校匹配：注册学校由云端锁定，注册后不可更换
const ALLOWED_SCHOOLS = [
  '山东技师学院',
  '山东力明科技职业学院',
  '山东医药技师学院',
  '泰安技师学院'
]

const timelineShare = require('../../utils/timeline-share')

Page({
  data: {
    name: '',
    userInfo: {},
    boundUniversity: '',
    // checking | register | match | locked
    state: 'checking',
    loadingMatch: false,
    registering: false
  },

  onShareAppMessage: timelineShare.onShareAppMessage,
  onShareTimeline: timelineShare.onShareTimeline,

  onLoad(options) {
    timelineShare.prepare(this, options)
    let name = ''
    try {
      name = options && options.name ? decodeURIComponent(options.name) : ''
    } catch (e) {
      name = (options && options.name) || ''
    }
    if (ALLOWED_SCHOOLS.indexOf(name) === -1) {
      wx.showToast({ title: '学校不存在', icon: 'none' })
      return
    }
    this.setData({ name })
    wx.setNavigationBarTitle({ title: name })
  },

  onShow() {
    const app = getApp()
    const userInfo = (app && app.ensureLocalUser && app.ensureLocalUser()) ||
      wx.getStorageSync('user_info') || {}
    this.setData({ userInfo })
    this.loadBinding()
  },

  // 以云端记录为准读取已注册学校；云端不可用时回退到本地缓存
  async loadBinding() {
    const local = wx.getStorageSync('user_info') || {}
    let bound = local.university || ''
    let cloudOk = false

    try {
      if (wx.cloud) {
        const res = await wx.cloud.callFunction({
          name: 'matchRoom',
          data: { action: 'profile' }
        })
        const result = res.result || {}
        if (result.code === 0) {
          cloudOk = true
          bound = (result.data && result.data.university) || ''
        }
      }
    } catch (e) {
      console.warn('读取注册学校失败，使用本地缓存:', e)
    }

    if (bound && local.university !== bound) {
      const next = Object.assign({}, local, { university: bound })
      wx.setStorageSync('user_info', next)
      const app = getApp()
      if (app && app.globalData) app.globalData.userInfo = next
      this.setData({ userInfo: next })
    } else if (cloudOk && !bound && local.university) {
      // 云端尚无注册记录时，允许重新选择学校
      bound = ''
    }

    this.setData({ boundUniversity: bound })

    if (!bound) {
      this.setData({ state: 'register' })
      return
    }

    if (bound === this.data.name) {
      this.setData({ state: 'match' })
      return
    }

    this.setData({ state: 'locked' })
    if (this._redirectWarned) return
    this._redirectWarned = true

    const canNavigate = ALLOWED_SCHOOLS.indexOf(bound) !== -1
    wx.showModal({
      title: '学校已锁定',
      content: `你已在「${bound}」注册，以后只能在这个学校匹配，不能更换学校。`,
      confirmText: canNavigate ? '前往该校' : '返回首页',
      cancelText: '知道了',
      success: (res) => {
        if (res.confirm) this.goBoundSchool()
      }
    })
  },

  // 点击“注册”时明确提示：学校一经注册不可更改
  onRegister() {
    if (this.data.registering) return
    const name = this.data.name

    wx.showModal({
      title: '注册学校确认',
      content: `你正在注册「${name}」。注册后以后只能在这个学校匹配，学校不可更改。确认注册吗？`,
      confirmText: '确认注册',
      cancelText: '取消',
      success: (res) => {
        if (res.confirm) this.doRegister(name)
      }
    })
  },

  async doRegister(name) {
    if (!wx.cloud) {
      wx.showToast({ title: '云开发未初始化', icon: 'none' })
      return
    }

    this.setData({ registering: true })
    try {
      const res = await wx.cloud.callFunction({
        name: 'matchRoom',
        data: {
          action: 'register',
          userInfo: Object.assign({}, this.data.userInfo, { university: name })
        }
      })
      const result = res.result || {}

      if (result.code === 0) {
        const bound = (result.data && result.data.university) || name
        const stored = wx.getStorageSync('user_info') || {}
        stored.university = bound
        wx.setStorageSync('user_info', stored)

        const app = getApp()
        if (app && app.globalData) app.globalData.userInfo = stored

        this.setData({
          userInfo: stored,
          boundUniversity: bound,
          state: 'match'
        })
        wx.showToast({ title: '注册成功', icon: 'success' })
        return
      }

      wx.showToast({ title: result.msg || '注册失败', icon: 'none', duration: 2500 })
      if (result.code === 403) this.loadBinding()
    } catch (e) {
      console.error('注册失败:', e)
      wx.showToast({ title: '网络异常，请稍后再试', icon: 'none' })
    } finally {
      this.setData({ registering: false })
    }
  },

  goBoundSchool() {
    const bound = this.data.boundUniversity
    if (!bound) return

    if (ALLOWED_SCHOOLS.indexOf(bound) === -1) {
      wx.switchTab({ url: '/pages/chat-list/chat-list' })
      return
    }

    wx.redirectTo({
      url: `/pages/school-match/index?name=${encodeURIComponent(bound)}`,
      fail: () => wx.switchTab({ url: '/pages/chat-list/chat-list' })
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

    if (this.data.state === 'register' || this.data.state === 'checking') {
      wx.showToast({ title: '请先完成本校注册', icon: 'none' })
      return
    }
    if (this.data.state === 'locked' || this.data.boundUniversity !== this.data.name) {
      wx.showToast({ title: '只能在本校匹配', icon: 'none' })
      return
    }

    this.setData({ loadingMatch: true })

    try {
      const res = await wx.cloud.callFunction({
        name: 'matchRoom',
        data: {
          action: 'find',
          userInfo: Object.assign({}, this.data.userInfo, {
            university: this.data.boundUniversity
          })
        }
      })
      const result = res.result || {}

      if (result.code === 0 && result.data && result.data.roomId) {
        wx.showToast({ title: '匹配成功', icon: 'success' })
        this.openRoom(result.data.roomId)
      } else if (result.code === 403) {
        wx.showToast({ title: result.msg || '学校已锁定', icon: 'none', duration: 2500 })
        this.loadBinding()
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
