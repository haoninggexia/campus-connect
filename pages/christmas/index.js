// pages/christmas/index.js
// 圣诞树留言箱：种树 -> 选样式 -> 设昵称 -> 分享裂变 -> 朋友挂祝福 -> 平安夜统一拆封
const app = getApp()
const REVEAL_AT = new Date('2026-12-24T20:00:00+08:00').getTime()

const TREE_STYLES = [
  { key: 'green', label: '胖胖松', c1: '#4fd18b', c2: '#116b45' },
  { key: 'white', label: '雪绒松', c1: '#f2fbff', c2: '#b9d8e8' },
  { key: 'round', label: '圆圆松', c1: '#63d69a', c2: '#1f8a5a' },
  { key: 'layer', label: '层层松', c1: '#2fbf74', c2: '#0b5c3a' },
  { key: 'blue', label: '蓝霜松', c1: '#86d8ff', c2: '#3a70c8' },
  { key: 'pink', label: '粉粉松', c1: '#ff9fc8', c2: '#c44b8c' },
  { key: 'gold', label: '金亮松', c1: '#ffe08a', c2: '#c9922c' },
  { key: 'wool', label: '毛线松', c1: '#9be0a8', c2: '#3f9a6d' }
]

const SCENE_STYLES = [
  { key: 'night', label: '星夜', bg: 'radial-gradient(circle at 50% 15%, #3a2b7a 0%, #12082b 55%, #060314 100%)' },
  { key: 'snow', label: '雪原', bg: 'linear-gradient(180deg, #8fc7f5 0%, #e8f6ff 65%, #ffffff 100%)' },
  { key: 'city', label: '城市', bg: 'linear-gradient(180deg, #18234f 0%, #3d3a79 55%, #f1b7a8 100%)' },
  { key: 'sea', label: '海边', bg: 'linear-gradient(180deg, #0a2f5c 0%, #176b9c 55%, #b9e6f5 100%)' },
  { key: 'forest', label: '森林', bg: 'linear-gradient(180deg, #0d3b2e 0%, #1f6b4e 60%, #a8d8b9 100%)' },
  { key: 'aurora', label: '极光', bg: 'linear-gradient(180deg, #071a3a 0%, #164b6b 45%, #52c7a5 100%)' },
  { key: 'candy', label: '糖果', bg: 'linear-gradient(180deg, #5b235e 0%, #c46a9e 55%, #ffe1ec 100%)' },
  { key: 'star', label: '星河', bg: 'radial-gradient(circle at 80% 20%, #6a3bb5 0%, #1c1250 50%, #050314 100%)' },
  { key: 'village', label: '小镇', bg: 'linear-gradient(180deg, #1b2245 0%, #4a3a68 60%, #d9c9e8 100%)' },
  { key: 'dream', label: '梦境', bg: 'linear-gradient(180deg, #2b1b5c 0%, #8c5bc4 50%, #ffd7e8 100%)' }
]

const TOPPERS = [
  { key: 'bow', label: '蝴蝶结', emoji: '🎀' },
  { key: 'star', label: '星星', emoji: '⭐' },
  { key: 'santa', label: '圣诞帽', emoji: '🎅' },
  { key: 'heart', label: '爱心', emoji: '💖' },
  { key: 'candy', label: '糖果', emoji: '🍬' },
  { key: 'gift', label: '礼物', emoji: '🎁' },
  { key: 'snowman', label: '雪人', emoji: '⛄' },
  { key: 'bell', label: '铃铛', emoji: '🔔' }
]

const GIFTS = ['🎁', '❤️', '✨', '🍬', '🎄', '🌟', '☕', '🧧']
const ORNAMENTS = [
  { x: 50, y: 15, emoji: '⭐' },
  { x: 33, y: 30, emoji: '❤️' },
  { x: 67, y: 31, emoji: '🍬' },
  { x: 24, y: 48, emoji: '🎁' },
  { x: 76, y: 49, emoji: '🔔' },
  { x: 40, y: 55, emoji: '✨' },
  { x: 61, y: 62, emoji: '🧧' },
  { x: 18, y: 70, emoji: '🌟' },
  { x: 82, y: 72, emoji: '☕' }
]

const MAX_TREE_GIFTS = 60
const TREE_GIFT_SLOTS = [
  { x: 50, y: 18 },
  { x: 38, y: 30 },
  { x: 62, y: 31 },
  { x: 29, y: 40 },
  { x: 50, y: 42 },
  { x: 71, y: 41 },
  { x: 22, y: 50 },
  { x: 39, y: 52 },
  { x: 60, y: 52 },
  { x: 78, y: 51 },
  { x: 17, y: 60 },
  { x: 31, y: 62 },
  { x: 45, y: 63 },
  { x: 58, y: 63 },
  { x: 72, y: 62 },
  { x: 83, y: 61 },
  { x: 22, y: 69 },
  { x: 36, y: 71 },
  { x: 50, y: 72 },
  { x: 64, y: 71 },
  { x: 78, y: 69 },
  { x: 28, y: 77 },
  { x: 42, y: 79 },
  { x: 57, y: 79 },
  { x: 71, y: 77 },
  { x: 34, y: 84 },
  { x: 50, y: 85 },
  { x: 66, y: 84 },
  { x: 43, y: 90 },
  { x: 57, y: 90 }
]

function buildTreeOrnaments(blessings) {
  const list = Array.isArray(blessings) ? blessings : []
  const overflow = Math.max(0, list.length - MAX_TREE_GIFTS)
  let visible = list
  if (overflow > 0) {
    visible = [list[0]].concat(list.slice(-(MAX_TREE_GIFTS - 1)))
  }
  const ornaments = visible.map((item, index) => {
    const slot = TREE_GIFT_SLOTS[index % TREE_GIFT_SLOTS.length]
    const cycle = Math.floor(index / TREE_GIFT_SLOTS.length)
    const shift = cycle === 0 ? 0 : (cycle % 2 === 1 ? 2 : -2)
    return {
      id: item.id || `${item.createdAt || 0}-${index}`,
      gift: item.gift || '🎁',
      fromName: item.fromName || '匿名朋友',
      x: slot.x + shift,
      y: slot.y + shift * 0.6,
      z: 8 + (index % 4)
    }
  })
  return { ornaments, overflow }
}

function findByKey(list, key, fallback) {
  return list.find(item => item.key === key) || fallback
}

function pad(n) {
  return n < 10 ? '0' + n : '' + n
}

Page({
  data: {
    stage: 'loading',
    tree: null,
    blessings: [],
    treeOrnaments: [],
    treeOrnamentOverflow: 0,
    isOwner: false,
    loading: false,
    countdown: '--',
    countdownDays: '--',

    treeStyles: TREE_STYLES,
    sceneStyles: SCENE_STYLES,
    toppers: TOPPERS,
    gifts: GIFTS,
    ornaments: ORNAMENTS,

    decorateTab: 'tree',
    selTree: 'pink',
    selScene: 'night',
    selTopper: 'bow',
    treeC1: '#ff9fc8',
    treeC2: '#c44b8c',
    sceneBg: SCENE_STYLES[0].bg,
    topperEmoji: '🎀',

    ownerName: '',
    ownerAvatar: '',
    blessAvatar: '',
    blessName: '',
    blessContent: '',
    blessGift: '🎁',

    panel: { decorate: false, name: false, share: false, bless: false, list: false },
    posterPath: ''
  },

  noop() {},

  onLoad(options) {
    this._applyLocalUser()
    if (options && options.treeCode) {
      this.loadTree(String(options.treeCode).toUpperCase())
    } else {
      this.loadMyTree()
    }
    this._startCountdown()
  },

  onShow() {
    this._startCountdown()
  },

  onHide() {
    this._clearCountdown()
  },

  onUnload() {
    this._clearCountdown()
  },

  _applyLocalUser() {
    const user = (app.ensureLocalUser && app.ensureLocalUser()) || wx.getStorageSync('user_info') || {}
    const avatar = user.customAvatar || user.avatarUrl || ''
    this.setData({
      ownerName: user.nickName || '',
      ownerAvatar: avatar,
      blessAvatar: avatar,
      blessName: user.nickName || ''
    })
  },

  _startCountdown() {
    this._clearCountdown()
    const tick = () => {
      const remain = REVEAL_AT - Date.now()
      if (remain <= 0) {
        this.setData({ countdown: '已拆封', countdownDays: '0' })
        return
      }
      const days = Math.floor(remain / 86400000)
      const hours = Math.floor((remain % 86400000) / 3600000)
      const minutes = Math.floor((remain % 3600000) / 60000)
      const seconds = Math.floor((remain % 60000) / 1000)
      this.setData({
        countdownDays: String(days),
        countdown: `${days}天 ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
      })
    }
    tick()
    this._countdownTimer = setInterval(tick, 1000)
  },

  _clearCountdown() {
    if (this._countdownTimer) {
      clearInterval(this._countdownTimer)
      this._countdownTimer = null
    }
  },

  _syncStyleDisplay(patch) {
    const treeStyle = findByKey(TREE_STYLES, patch.treeStyle, TREE_STYLES[5])
    const sceneStyle = findByKey(SCENE_STYLES, patch.sceneStyle, SCENE_STYLES[0])
    const topper = findByKey(TOPPERS, patch.topperStyle, TOPPERS[0])
    this.setData({
      treeC1: treeStyle.c1,
      treeC2: treeStyle.c2,
      sceneBg: sceneStyle.bg,
      topperEmoji: topper.emoji
    })
  },

  async _call(action, extra, successTip, silentCodes) {
    if (this.data.loading) return null
    this.setData({ loading: true })
    wx.showLoading({ title: '处理中...', mask: true })
    try {
      const res = await wx.cloud.callFunction({
        name: 'christmasTree',
        data: Object.assign({ action }, extra || {})
      })
      const result = (res && res.result) || {}
      wx.hideLoading()
      this.setData({ loading: false })
      if (result.code !== 0) {
        const silent = Array.isArray(silentCodes) && silentCodes.includes(result.code)
        if (!silent) wx.showToast({ title: result.msg || '操作失败', icon: 'none', duration: 2200 })
        return silent ? result : null
      }
      if (successTip) wx.showToast({ title: successTip, icon: 'success' })
      return result
    } catch (e) {
      wx.hideLoading()
      this.setData({ loading: false })
      console.error('[christmas] 云函数调用失败:', e)
      wx.showToast({ title: '网络异常，请稍后再试', icon: 'none' })
      return null
    }
  },

  async loadMyTree() {
    const result = await this._call('myTree', {}, '', [404])
    if (!result || result.code === 404) {
      this.setData({ stage: 'landing' })
      return
    }
    this._applyTreeData(result.data, true)
  },

  async loadTree(treeCode) {
    const result = await this._call('get', { treeCode }, '', [404])
    if (!result || result.code === 404) {
      wx.showToast({ title: '没找到这棵树', icon: 'none' })
      this.setData({ stage: 'landing' })
      return
    }
    this._applyTreeData(result.data, !!result.data.isOwner)
  },

  _applyTreeData(tree, isOwner) {
    if (!tree) return
    const blessingView = buildTreeOrnaments(tree.blessings)
    this.setData({
      stage: isOwner ? 'mine' : 'visitor',
      tree,
      blessings: tree.blessings || [],
      treeOrnaments: blessingView.ornaments,
      treeOrnamentOverflow: blessingView.overflow,
      isOwner,
      selTree: tree.treeStyle || 'pink',
      selScene: tree.sceneStyle || 'night',
      selTopper: tree.topperStyle || 'bow',
      ownerName: tree.ownerName || this.data.ownerName,
      ownerAvatar: tree.ownerAvatar || this.data.ownerAvatar
    })
    this._syncStyleDisplay(tree)
  },

  onGoPlant() {
    if (this.data.stage === 'mine' && this.data.tree) {
      this._openPanel('share')
      return
    }
    this._openPanel('decorate')
  },

  _openPanel(name) {
    const panel = Object.assign({}, this.data.panel)
    Object.keys(panel).forEach(key => { panel[key] = false })
    panel[name] = true
    this.setData({ panel })
  },

  _closePanel(name) {
    const panel = Object.assign({}, this.data.panel)
    panel[name] = false
    this.setData({ panel })
  },

  onClosePanel(e) {
    const name = e.currentTarget.dataset.panel
    if (name) this._closePanel(name)
  },

  onDecorateTab(e) {
    this.setData({ decorateTab: e.currentTarget.dataset.tab })
  },

  onSelectTree(e) {
    const key = e.currentTarget.dataset.key
    const style = findByKey(TREE_STYLES, key, TREE_STYLES[5])
    this.setData({ selTree: key, treeC1: style.c1, treeC2: style.c2 })
  },

  onSelectScene(e) {
    const key = e.currentTarget.dataset.key
    const style = findByKey(SCENE_STYLES, key, SCENE_STYLES[0])
    this.setData({ selScene: key, sceneBg: style.bg })
  },

  onSelectTopper(e) {
    const key = e.currentTarget.dataset.key
    const style = findByKey(TOPPERS, key, TOPPERS[0])
    this.setData({ selTopper: key, topperEmoji: style.emoji })
  },

  onRandomStyle() {
    const pick = list => list[Math.floor(Math.random() * list.length)]
    const tree = pick(TREE_STYLES)
    const scene = pick(SCENE_STYLES)
    const topper = pick(TOPPERS)
    this.setData({
      selTree: tree.key, treeC1: tree.c1, treeC2: tree.c2,
      selScene: scene.key, sceneBg: scene.bg,
      selTopper: topper.key, topperEmoji: topper.emoji
    })
  },

  onConfirmDecorate() {
    this._closePanel('decorate')
    this._openPanel('name')
  },

  onOwnerNameInput(e) {
    this.setData({ ownerName: e.detail.value })
  },

  async onChooseOwnerAvatar() {
    try {
      const res = await wx.chooseMedia({ count: 1, mediaType: ['image'], sourceType: ['album', 'camera'] })
      const file = res.tempFiles && res.tempFiles[0]
      if (file) this.setData({ ownerAvatar: file.tempFilePath })
    } catch (e) {
      if (e && e.errMsg && e.errMsg.includes('cancel')) return
      wx.showToast({ title: '选择头像失败', icon: 'none' })
    }
  },

  async onConfirmName() {
    const name = String(this.data.ownerName || '').trim()
    if (!name) {
      wx.showToast({ title: '填个昵称吧，朋友才认得出', icon: 'none' })
      return
    }
    const result = await this._call('create', {
      ownerName: name,
      ownerAvatar: this.data.ownerAvatar,
      treeStyle: this.data.selTree,
      sceneStyle: this.data.selScene,
      topperStyle: this.data.selTopper
    }, '种好啦')
    if (!result) return
    this._applyTreeData(result.data, true)
    this._closePanel('name')
    this._openPanel('share')
  },

  async onSaveStyle() {
    const result = await this._call('updateStyle', {
      treeStyle: this.data.selTree,
      sceneStyle: this.data.selScene,
      topperStyle: this.data.selTopper
    }, '保存成功')
    if (!result) return
    this._applyTreeData(result.data, true)
    this._closePanel('decorate')
  },

  onInvite() {
    this._openPanel('share')
  },

  onCopyCode() {
    const code = this.data.tree && this.data.tree.treeCode
    if (!code) return
    wx.setClipboardData({
      data: code,
      success: () => wx.showToast({ title: '树号已复制', icon: 'success' })
    })
  },

  onBless() {
    if (!this.data.tree) return
    this.setData({ blessName: this.data.blessName || '' })
    this._openPanel('bless')
  },

  onBlessNameInput(e) {
    this.setData({ blessName: e.detail.value })
  },

  onBlessContentInput(e) {
    this.setData({ blessContent: e.detail.value })
  },

  onSelectGift(e) {
    this.setData({ blessGift: e.currentTarget.dataset.gift })
  },

  async onSubmitBless() {
    const content = String(this.data.blessContent || '').trim()
    if (!content) {
      wx.showToast({ title: '写句祝福吧', icon: 'none' })
      return
    }
    const result = await this._call('addBlessing', {
      treeCode: this.data.tree.treeCode,
      fromName: String(this.data.blessName || '').trim() || '匿名朋友',
      fromAvatar: this.data.blessAvatar,
      content,
      gift: this.data.blessGift
    }, '祝福挂好啦')
    if (!result) return
    this._closePanel('bless')
    await this.loadTree(this.data.tree.treeCode)
    this.setData({ blessContent: '' })
  },

  onViewBlessings() {
    this._openPanel('list')
  },

  onGoMyTree() {
    wx.reLaunch({ url: '/pages/christmas/index' })
  },

  onShareAppMessage() {
    const tree = this.data.tree
    if (!tree) {
      return {
        title: '我种了一棵圣诞树，来挂个祝福吧 🎄',
        path: '/pages/christmas/index',
        imageUrl: this.data.posterPath || ''
      }
    }
    return {
      title: `${tree.ownerName}的圣诞树等你来挂祝福 🎄`,
      path: `/pages/christmas/index?treeCode=${tree.treeCode}`,
      imageUrl: this.data.posterPath || ''
    }
  },

  onShareTimeline() {
    const tree = this.data.tree
    return {
      title: tree ? `${tree.ownerName}的圣诞树等你来挂祝福 🎄` : '种一棵圣诞树，平安夜一起拆祝福',
      query: tree ? `treeCode=${tree.treeCode}` : '',
      imageUrl: this.data.posterPath || ''
    }
  },

  async onSavePoster() {
    try {
      await this._drawPoster()
    } catch (e) {
      const msg = (e && (e.errMsg || e.message)) || ''
      console.error('[christmas] 海报生成失败:', e)
      let title = '海报生成失败'
      if ((e && e.errno === 112) || /privacy agreement/i.test(msg)) {
        title = '相册权限未声明'
      } else if (/auth deny|authorize/i.test(msg)) {
        title = '请授权相册权限'
      }
      wx.showToast({ title, icon: 'none' })
    }
  },

  _ensureSavePermission() {
    return new Promise((resolve, reject) => {
      const checkAlbumScope = () => {
        wx.getSetting({
          success: (res) => {
            if (res.authSetting && res.authSetting['scope.writePhotosAlbum'] === false) {
              wx.showModal({
                title: '需要相册权限',
                content: '保存海报需要开启“保存到相册”权限，是否前往设置？',
                confirmText: '去设置',
                success: (modal) => {
                  if (!modal.confirm) {
                    reject(new Error('用户拒绝相册权限'))
                    return
                  }
                  wx.openSetting({
                    success: (setting) => {
                      const granted = setting.authSetting && setting.authSetting['scope.writePhotosAlbum']
                      granted ? resolve() : reject(new Error('未开启相册权限'))
                    },
                    fail: reject
                  })
                },
                fail: reject
              })
            } else {
              resolve()
            }
          },
          fail: reject
        })
      }
      if (typeof wx.requirePrivacyAuthorize === 'function') {
        wx.requirePrivacyAuthorize({ success: checkAlbumScope, fail: reject })
      } else {
        checkAlbumScope()
      }
    })
  },

  _drawPoster() {
    return new Promise((resolve, reject) => {
      wx.createSelectorQuery().in(this).select('#poster').fields({ node: true, size: true }).exec(async (res) => {
        try {
          if (!res || !res[0] || !res[0].node) throw new Error('canvas node missing')
          const canvas = res[0].node
          const width = res[0].width
          const height = res[0].height
          const dpr = wx.getSystemInfoSync().pixelRatio || 2
          canvas.width = width * dpr
          canvas.height = height * dpr
          const ctx = canvas.getContext('2d')
          ctx.scale(dpr, dpr)

          const bg = ctx.createLinearGradient(0, 0, 0, height)
          bg.addColorStop(0, '#1b1050')
          bg.addColorStop(0.6, '#0d0828')
          bg.addColorStop(1, '#050314')
          ctx.fillStyle = bg
          ctx.fillRect(0, 0, width, height)

          ctx.fillStyle = 'rgba(255,255,255,0.75)'
          for (let i = 0; i < 60; i++) {
            const x = Math.random() * width
            const y = Math.random() * height * 0.7
            const r = Math.random() * 1.6 + 0.4
            ctx.beginPath()
            ctx.arc(x, y, r, 0, Math.PI * 2)
            ctx.fill()
          }

          const cx = width / 2
          const top = height * 0.26
          const layerH = height * 0.13
          const widths = [width * 0.24, width * 0.34, width * 0.44, width * 0.56]
          for (let i = 0; i < widths.length; i++) {
            const w = widths[i]
            const y = top + i * layerH * 0.72
            const grad = ctx.createLinearGradient(0, y, 0, y + layerH)
            grad.addColorStop(0, this.data.treeC1)
            grad.addColorStop(1, this.data.treeC2)
            ctx.fillStyle = grad
            ctx.beginPath()
            ctx.moveTo(cx, y)
            ctx.lineTo(cx + w, y + layerH)
            ctx.lineTo(cx - w, y + layerH)
            ctx.closePath()
            ctx.fill()
          }
          ctx.fillStyle = '#6b3f2a'
          ctx.fillRect(cx - width * 0.025, top + layerH * 3.15, width * 0.05, height * 0.06)

          ctx.font = `${Math.round(width * 0.1)}px serif`
          ctx.textAlign = 'center'
          ctx.fillText(this.data.topperEmoji, cx, top - height * 0.02)

          const gifts = ['⭐', '❤️', '🎁', '🍬', '🔔']
          for (let i = 0; i < gifts.length; i++) {
            ctx.font = `${Math.round(width * 0.038)}px serif`
            ctx.fillText(gifts[i], cx + (i - 2) * width * 0.13, top + layerH * (0.9 + (i % 2) * 0.7))
          }

          ctx.fillStyle = '#fff8f2'
          ctx.font = `bold ${Math.round(width * 0.062)}px sans-serif`
          ctx.fillText(`${this.data.tree ? this.data.tree.ownerName : this.data.ownerName}的圣诞树`, cx, height * 0.78)
          ctx.font = `${Math.round(width * 0.036)}px sans-serif`
          ctx.fillStyle = '#ffd9e8'
          ctx.fillText(this.data.tree ? `树号 ${this.data.tree.treeCode}` : '平安夜 20:00 一起拆祝福', cx, height * 0.83)
          ctx.fillStyle = '#b9a8ff'
          ctx.font = `${Math.round(width * 0.03)}px sans-serif`
          ctx.fillText('发给朋友，请他来挂一份祝福', cx, height * 0.875)

          const temp = await new Promise((resolveTemp, rejectTemp) => {
            wx.canvasToTempFilePath({
              canvas,
              success: r => resolveTemp(r.tempFilePath),
              fail: rejectTemp
            })
          })
          this.setData({ posterPath: temp })
          await this._ensureSavePermission()
          await new Promise((resolveSave, rejectSave) => {
            wx.saveImageToPhotosAlbum({
              filePath: temp,
              success: () => {
                wx.showToast({ title: '已保存到相册', icon: 'success' })
                resolveSave()
              },
              fail: rejectSave
            })
          })
          resolve(temp)
        } catch (e) {
          reject(e)
        }
      })
    })
  }
})
