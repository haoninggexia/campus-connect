// pages/closed/closed.js
// 启动状态页：未到开放时段时展示倒计时与提示语；到点自动放行进入首页。
// 放行判定一律以服务端 getAppStatus 返回的 isOpen 为准，本地时间仅用于倒计时展示。
const POLL_INTERVAL = 60 * 1000

const timelineShare = require('../../utils/timeline-share')

Page({
  data: {
    loaded: false,
    checking: false,
    message: '',
    countdown: '',
    scheduleText: '',
    nextOpenTime: 0,
    universities: []
  },

  onShareAppMessage: timelineShare.onShareAppMessage,
  onShareTimeline: timelineShare.onShareTimeline,

  onLoad(options) {
    timelineShare.prepare(this, options)
    // 预览模式：带 ?preview=1 时强制渲染未开放页，正常用户不受影响
    this._preview = !!(options && options.preview === '1')
    this._serverOffset = 0 // 服务端时间 - 本地时间
    this._entering = false
    this._checking = false
    this._needForce = false
    this._tickTimer = null
    this._pollTimer = null
  },

  onShow() {
    this.checkStatus()
  },

  onHide() {
    this.clearTimers()
  },

  onUnload() {
    this.clearTimers()
  },

  clearTimers() {
    if (this._tickTimer) {
      clearInterval(this._tickTimer)
      this._tickTimer = null
    }
    if (this._pollTimer) {
      clearInterval(this._pollTimer)
      this._pollTimer = null
    }
  },

  onManualRefresh() {
    this._needForce = true
    this.checkStatus()
  },

  async checkStatus() {
    if (this._checking) return
    this._checking = true
    this.setData({ checking: true })

    try {
      if (this._preview) {
        // 预览模式：用 release 环境拉真实配置，但强制当成未开放来渲染
        const res = await wx.cloud.callFunction({
          name: 'getAppStatus',
          data: { force: true, envVersion: 'release' }
        })
        const status = Object.assign({}, (res && res.result) || {}, {
          isOpen: false,
          reason: 'preview'
        })
        if (!status.message) status.message = '预览模式：当前未开放提示语'
        if (!status.todayWindowsText) status.todayWindowsText = '21:00 - 23:00'
        if (!status.nextOpenTime) status.nextOpenTime = Date.now() + 2 * 60 * 60 * 1000
        if (!status.universities || !status.universities.length) {
          status.universities = [{
            id: 'preview',
            name: '示例大学（预览）',
            message: '',
            groupText: '预览引导文字',
            groupTip: '长按二维码可保存或识别',
            qrFileId: '',
            showQr: true
          }]
        }
        this.applyClosedStatus(status)
        return
      }

      const res = await wx.cloud.callFunction({
        name: 'getAppStatus',
        data: { force: !!this._needForce, envVersion: getApp().globalData.envVersion }
      })
      this._needForce = false
      const status = res && res.result

      // 云函数异常时放行，避免把用户挡在门外
      if (!status || status.code !== 0) {
        console.warn('开放状态异常，放行进入:', status)
        this.enterApp()
        return
      }

      // 用服务端时间校准本地时钟偏移（仅用于倒计时显示）
      this._serverOffset = (status.serverTime || Date.now()) - Date.now()

      if (status.isOpen) {
        this.enterApp()
        return
      }

      this.applyClosedStatus(status)
    } catch (e) {
      console.warn('获取开放状态失败，放行进入:', e)
      this.enterApp()
    } finally {
      this._checking = false
      this.setData({ checking: false })
    }
  },

  applyClosedStatus(status) {
    this.setData({
      loaded: true,
      message: status.message || '我们打造了一个纯绿色同校交友平台，这绝不是又一个校园论坛，而是1对1在线聊天室，正在攻克第一所院校--山东医药技师学院！',
      scheduleText: status.todayWindowsText || '',
      nextOpenTime: status.nextOpenTime || 0,
      universities: (status.universities || []).map(u => ({
        id: u.id,
        name: u.name,
        message: u.message || '',
        groupText: u.groupText || '',
        groupTip: u.groupTip || '',
        qrFileId: u.qrFileId || '',
        showQr: u.showQr !== false
      }))
    })
    this.startTimers()
  },

  startTimers() {
    if (!this._tickTimer) {
      this.tick()
      this._tickTimer = setInterval(() => this.tick(), 1000)
    }
    if (!this._pollTimer && !this._preview) {
      this._pollTimer = setInterval(() => {
        this.checkStatus()
      }, POLL_INTERVAL)
    }
  },

  tick() {
    const nextOpen = this.data.nextOpenTime
    if (!nextOpen) {
      if (this.data.countdown) this.setData({ countdown: '' })
      return
    }

    const remain = nextOpen - (Date.now() + this._serverOffset)
    if (remain <= 0) {
      // 到点：立即强制复查（绕过云函数短缓存）
      this.setData({ countdown: '00:00:00' })
      if (this._preview) return
      if (!this._checking) {
        this._needForce = true
        this.checkStatus()
      }
      return
    }

    this.setData({ countdown: this.formatDuration(remain) })
  },

  formatDuration(ms) {
    const total = Math.floor(ms / 1000)
    const hours = Math.floor(total / 3600)
    const minutes = Math.floor((total % 3600) / 60)
    const seconds = total % 60
    return `${this.pad2(hours)}:${this.pad2(minutes)}:${this.pad2(seconds)}`
  },

  pad2(n) {
    return n < 10 ? '0' + n : '' + n
  },

  // 点击大学 -> 跳转到该校专属未开放页，携带该校内容
  onUniversityTap(e) {
    const id = e.currentTarget.dataset.id
    const item = this.data.universities.find(u => u.id === id)
    if (!item) return
    const payload = encodeURIComponent(JSON.stringify({
      id: item.id,
      name: item.name,
      message: item.message,
      groupText: item.groupText,
      groupTip: item.groupTip,
      qrFileId: item.qrFileId,
      showQr: item.showQr
    }))
    wx.navigateTo({
      url: `/pages/university-detail/university-detail?data=${payload}`,
      fail: (err) => {
        console.error('打开学校页失败:', err)
      }
    })
  },

  // 隐藏入口：长按 LOGO 打开管理页（页面无任何可见入口）
  // 返回本页时 onShow 会重新拉取状态，保存的配置即时可见
  onSecretLongPress() {
    wx.navigateTo({
      url: '/pages/admin-config/admin-config',
      fail: (e) => {
        console.error('打开管理页失败（请确认已部署并注册页面）:', e)
      }
    })
  },

  enterApp() {
    if (this._entering) return
    this._entering = true
    this.clearTimers()
    wx.switchTab({
      url: '/pages/chat-list/chat-list',
      fail: (e) => {
        console.error('进入首页失败:', e)
        this._entering = false
      }
    })
  }
})
