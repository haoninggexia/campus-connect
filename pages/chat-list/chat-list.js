// pages/chat-list/chat-list.js
// 离线（异步）聊天室首页：只有「匹配」和「被匹配」两个按钮

const STATUS_CACHE_KEY = 'match_status_cache'
const STATUS_POLL_INTERVAL = 3000

Page({
  data: {
    userInfo: {},
    matchedEnabled: false,
    status: 'closed',
    expireAt: 0,
    countdown: '',
    matchedCount: 0,
    tip: '开启后 24 小时内都可以被匹配，到时自动关闭',
    loadingMatch: false,
    loadingMatched: false
  },

  onLoad() {
    this.applyCachedStatus()
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0 })
    }

    const userInfo = (getApp().ensureLocalUser && getApp().ensureLocalUser()) ||
      wx.getStorageSync('user_info') || {}
    this.setData({ userInfo })

    this.loadStatus(false)
    this.startStatusPolling()
  },

  onHide() {
    this.stopStatusPolling()
  },

  onUnload() {
    this.stopStatusPolling()
  },

  applyCachedStatus() {
    try {
      const cached = wx.getStorageSync(STATUS_CACHE_KEY) || {}
      if (cached.status === 'waiting' && cached.expireAt > Date.now()) {
        this.setData({
          status: 'waiting',
          matchedEnabled: true,
          expireAt: cached.expireAt,
          countdown: this.formatCountdown(cached.expireAt),
          tip: '网络恢复后会自动同步被匹配状态'
        })
        this.startStatusPolling()
      }
    } catch (e) {
      console.warn('读取本地匹配状态失败:', e)
    }
  },

  cacheStatus(status, expireAt) {
    try {
      wx.setStorageSync(STATUS_CACHE_KEY, {
        status,
        expireAt: expireAt || 0,
        updatedAt: Date.now()
      })
    } catch (e) {
      console.warn('缓存匹配状态失败:', e)
    }
  },

  callMatch(action, extra) {
    return wx.cloud.callFunction({
      name: 'matchRoom',
      data: {
        action,
        userInfo: this.data.userInfo,
        ...(extra || {})
      }
    })
  },

  async loadStatus(silent) {
    try {
      const res = await this.callMatch('status')
      const result = res.result || {}
      if (result.code !== 0) {
        if (!silent) wx.showToast({ title: result.msg || '状态同步失败', icon: 'none' })
        return
      }

      const data = result.data || {}
      const status = data.status || 'closed'
      const expireAt = Number(data.expireAt || 0)
      const matchedCount = Number(data.matchedCount || 0)
      const matchedEnabled = status === 'waiting'

      this.setData({
        status,
        matchedEnabled,
        expireAt,
        matchedCount,
        countdown: matchedEnabled ? this.formatCountdown(expireAt) : '',
        tip: this.getStatusTip(status, matchedCount)
      })
      this.cacheStatus(status, expireAt)
      this.startStatusPolling()
    } catch (e) {
      console.warn('同步匹配状态失败:', e)
      if (!silent) {
        wx.showToast({ title: '网络异常，已显示本地状态', icon: 'none' })
      }
    }
  },

  getStatusTip(status, matchedCount) {
    if (status === 'waiting') {
      return matchedCount > 0
        ? `已开启，期间已被匹配 ${matchedCount} 次，聊天可在「消息」页查看`
        : '已开启，等待其他用户匹配你'
    }
    if (status === 'matched' || status === 'in_chat') return '已匹配到用户，请到「消息」页进入聊天'
    return '开启后 24 小时内都可以被匹配，到时自动关闭'
  },

  formatCountdown(expireAt) {
    if (!expireAt) return ''
    const diff = expireAt - Date.now()
    if (diff <= 0) return '已到期'

    const hours = Math.floor(diff / (60 * 60 * 1000))
    const minutes = Math.floor((diff % (60 * 60 * 1000)) / (60 * 1000))
    const seconds = Math.floor((diff % (60 * 1000)) / 1000)
    const pad = (n) => String(n).padStart(2, '0')
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
  },

  startStatusPolling() {
    this.stopStatusPolling()
    if (!this.data.matchedEnabled) return

    this._statusTimer = setInterval(() => {
      this.loadStatus(true)
      if (this.data.matchedEnabled) {
        this.setData({ countdown: this.formatCountdown(this.data.expireAt) })
      }
    }, STATUS_POLL_INTERVAL)
  },

  stopStatusPolling() {
    if (this._statusTimer) {
      clearInterval(this._statusTimer)
      this._statusTimer = null
    }
  },

  openRoom(roomId, isCreator) {
    if (!roomId || this._navigateTimer) return

    this._navigateTimer = setTimeout(() => {
      this._navigateTimer = null
    }, 1500)

    wx.navigateTo({
      url: `/pages/chat-room/chat-room?roomId=${roomId}&isCreator=${isCreator ? 'true' : 'false'}`
    })
  },

  async onMatch() {
    if (this.data.loadingMatch) return
    this.setData({ loadingMatch: true })

    try {
      const res = await this.callMatch('find')
      const result = res.result || {}

      if (result.code === 0 && result.data && result.data.roomId) {
        wx.showToast({ title: '匹配成功', icon: 'success' })
        this.openRoom(result.data.roomId, true)
      } else {
        wx.showToast({ title: result.msg || '匹配失败', icon: 'none', duration: 2500 })
      }
    } catch (e) {
      console.error('匹配失败:', e)
      wx.showToast({ title: '网络异常，请稍后再试', icon: 'none' })
    } finally {
      this.setData({ loadingMatch: false })
    }
  },

  async onToggleMatched() {
    if (this.data.loadingMatched) return
    this.setData({ loadingMatched: true })

    const action = this.data.matchedEnabled ? 'disable' : 'enable'

    try {
      const res = await this.callMatch(action)
      const result = res.result || {}

      if (result.code === 0) {
        if (action === 'enable') {
          const expireAt = Number((result.data && result.data.expireAt) || Date.now() + 24 * 60 * 60 * 1000)
          this.setData({
            status: 'waiting',
            matchedEnabled: true,
            expireAt,
            matchedCount: 0,
            countdown: this.formatCountdown(expireAt),
            tip: '已开启，等待其他用户匹配你'
          })
          this.cacheStatus('waiting', expireAt)
          wx.showToast({ title: '被匹配已开启', icon: 'success' })
        } else {
          this.setData({
            status: 'closed',
            matchedEnabled: false,
            expireAt: 0,
            matchedCount: 0,
            countdown: '',
            tip: '已关闭，开启后 24 小时内都可以被匹配'
          })
          this.cacheStatus('closed', 0)
          wx.showToast({ title: '被匹配已关闭', icon: 'success' })
        }
        this.startStatusPolling()
      } else {
        wx.showToast({ title: result.msg || '操作失败', icon: 'none' })
      }
    } catch (e) {
      console.error('切换被匹配状态失败:', e)
      wx.showToast({ title: '网络异常，请稍后再试', icon: 'none' })
    } finally {
      this.setData({ loadingMatched: false })
    }
  }
})
