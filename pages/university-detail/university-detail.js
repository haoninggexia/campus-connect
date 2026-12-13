// pages/university-detail/university-detail.js
// 大学专属未开放页：内容由 closed 页从云端表格携带过来，各校独立编辑。
const DEFAULT_MESSAGE = '我们打造了一个纯绿色同校交友平台，这绝不是又一个校园论坛，而是1对1在线聊天室，正在攻克第一所院校--山东医药技师学院！'

const timelineShare = require('../../utils/timeline-share')

Page({
  data: {
    id: '',
    name: '',
    message: '',
    groupText: '',
    groupTip: '',
    qrFileId: '',
    showQr: true
  },

  onShareAppMessage: timelineShare.onShareAppMessage,
  onShareTimeline: timelineShare.onShareTimeline,

  onLoad(options) {
    timelineShare.prepare(this, options)
    let info = null
    try {
      info = options && options.data ? JSON.parse(decodeURIComponent(options.data)) : null
    } catch (e) {
      console.warn('学校页参数解析失败:', e)
    }
    if (!info) {
      wx.showToast({ title: '参数错误', icon: 'none' })
      return
    }
    this.setData({
      id: info.id || '',
      name: info.name || '',
      message: info.message || DEFAULT_MESSAGE,
      groupText: info.groupText || '',
      groupTip: info.groupTip || '',
      qrFileId: info.qrFileId || '',
      showQr: info.showQr !== false
    })
    if (info.name) wx.setNavigationBarTitle({ title: info.name })
  },

  // image 组件直接支持云文件 ID（基础库 2.3.0+），无临时 URL 过期问题
  onPreviewQr() {
    const fileId = this.data.qrFileId
    if (!fileId) return
    wx.previewImage({ current: fileId, urls: [fileId] })
  },

  onBack() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/closed/closed' })
    })
  }
})
