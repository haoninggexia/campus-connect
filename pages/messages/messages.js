// pages/messages/messages.js
// 消息页：展示已匹配用户与本地/云端聊天记录

const ROOMS_CACHE_KEY = 'chat_rooms_cache'

const timelineShare = require('../../utils/timeline-share')

Page({
  data: {
    rooms: [],
    loading: false,
    tip: ''
  },

  onShareAppMessage: timelineShare.onShareAppMessage,
  onShareTimeline: timelineShare.onShareTimeline,

  onLoad(options) {
    timelineShare.prepare(this, options)
    this.applyCachedRooms()
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 1 })
    }
    this.loadRooms()
  },

  onPullDownRefresh() {
    this.loadRooms().then(() => wx.stopPullDownRefresh())
  },

  applyCachedRooms() {
    try {
      const cached = wx.getStorageSync(ROOMS_CACHE_KEY) || []
      if (Array.isArray(cached) && cached.length) {
        const rooms = cached.map(room => this.decorateRoom(room))
        this.setData({
          rooms,
          tip: '网络恢复后会自动同步最新记录'
        })
        this.syncUnreadBadge(rooms)
      }
    } catch (e) {
      console.warn('读取本地会话缓存失败:', e)
    }
  },

  syncUnreadBadge(rooms) {
    const total = (rooms || []).reduce((sum, room) => {
      return sum + (Number(room.unreadCount) || 0)
    }, 0)
    const app = getApp()
    if (app && app.setUnreadTotal) {
      app.setUnreadTotal(total)
    }
  },

  cacheRooms(rooms) {
    try {
      wx.setStorageSync(ROOMS_CACHE_KEY, rooms)
    } catch (e) {
      console.warn('缓存会话列表失败:', e)
    }
  },

  async loadRooms() {
    if (this.data.loading) return
    this.setData({ loading: true })

    try {
      const userInfo = wx.getStorageSync('user_info') || {}
      const res = await wx.cloud.callFunction({
        name: 'getChatRooms',
        data: { limit: 50, userID: userInfo.userID || '' }
      })
      const result = res.result || {}

      if (result.code !== 0) {
        if (!this.data.rooms.length) {
          wx.showToast({ title: result.msg || '获取消息失败', icon: 'none' })
        }
        return
      }

      const rooms = (result.data || []).map(room => this.decorateRoom(room))
      this.setData({ rooms, tip: '' })
      this.cacheRooms(result.data || [])
      this.syncUnreadBadge(rooms)
    } catch (e) {
      console.error('获取消息列表失败:', e)
      if (!this.data.rooms.length) {
        this.setData({ tip: '网络异常，暂时无法加载聊天记录' })
        wx.showToast({ title: '网络异常，请稍后再试', icon: 'none' })
      } else {
        this.setData({ tip: '网络异常，当前显示本地聊天记录' })
      }
    } finally {
      this.setData({ loading: false })
    }
  },

  decorateRoom(room) {
    const ts = Number(room.lastMessageAt || room.lastActiveAt || 0)
    let marks = {}
    try {
      marks = wx.getStorageSync('unread_read_marks') || {}
    } catch (e) {
      marks = {}
    }

    const partnerID = room.otherUser && room.otherUser.userID
    const readAt = Number((partnerID && marks[partnerID]) || 0)
    const lastAt = Number(room.lastMessageAt || 0)
    let unread = Number(room.unreadCount || 0)

    // 已在聊天室看过这条消息时，即使云端未读计数同步延迟，也按已读显示
    if (readAt && lastAt && lastAt <= readAt) {
      unread = 0
    }

    return {
      ...room,
      unreadCount: unread,
      timeText: this.formatTime(ts),
      unreadText: unread > 99 ? '99+' : String(unread)
    }
  },

  formatTime(ts) {
    if (!ts) return ''
    const date = new Date(ts)
    const now = new Date()
    const pad = n => String(n).padStart(2, '0')

    const isSameDay = date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate()

    if (isSameDay) return `${pad(date.getHours())}:${pad(date.getMinutes())}`

    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000)
    const isYesterday = date.getFullYear() === yesterday.getFullYear() &&
      date.getMonth() === yesterday.getMonth() &&
      date.getDate() === yesterday.getDate()

    if (isYesterday) return '昨天'
    if (date.getFullYear() === now.getFullYear()) {
      return `${date.getMonth() + 1}月${date.getDate()}日`
    }
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  },

  onOpenRoom(e) {
    const roomId = e.currentTarget.dataset.roomid
    const readOnly = e.currentTarget.dataset.readonly === true ||
      e.currentTarget.dataset.readonly === 'true'
    if (!roomId) return

    wx.navigateTo({
      url: `/pages/chat-room/chat-room?roomId=${roomId}&readOnly=${readOnly ? 'true' : 'false'}`
    })
  }
})
