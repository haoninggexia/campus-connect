// pages/christmas/index.js
// 圣诞树留言箱 —— 插画风复刻版
// 流程：种树 -> 选树/场景/树顶 -> 设昵称 -> 分享 -> 朋友挂祝福 -> 平安夜 20:00 统一拆封
const app = getApp()
const D = require('../../utils/xmas-data.js')

const REVEAL_AT = new Date('2026-12-24T20:00:00+08:00').getTime()

/**
 * 生成树上灯串的散落位置（四层树冠内，避开中心挂件区）。
 * 返回 { left:'%', top:'%' } 供 WXML 内联使用。
 */
function buildLights() {
  const rows = [
    { y: 34, half: 9 },
    { y: 45, half: 15 },
    { y: 57, half: 21 },
    { y: 69, half: 27 }
  ]
  const out = []
  rows.forEach((row, ri) => {
    const count = 7 + ri * 2
    for (let i = 0; i < count; i++) {
      const t = (i + 1) / (count + 1)
      const spread = (t - 0.5) * 2 * row.half
      // 轻微纵向抖动，避免排成直线
      const jitter = ((i * 37 + ri * 11) % 7) / 7 * 3 - 1.5
      out.push({
        left: (50 + spread).toFixed(1) + '%',
        top: (row.y + jitter).toFixed(1) + '%'
      })
    }
  })
  return out
}

Page({
  data: {
    stage: 'loading', // loading | landing | mine | visitor
    tree: null,
    blessings: [],
    isOwner: false,
    loading: false,

    countdownDays: '--',
    countdownText: '--',
    revealed: false,

    // 视觉配置
    treeThemes: D.TREE_THEMES,
    scenes: D.SCENES,
    toppers: D.TOPPERS,
    ornaments: D.ORNAMENTS,
    ornamentCats: D.ORNAMENT_CATS,

    selTheme: 'violet',
    selScene: 'dusk',
    selTopper: 'bow',

    // 灯串（树上散落的发光点）
    lights: buildLights(),

    // 插画风树体 PNG（按主题切换）
    treeArt: '/image/xmas/tree_violet.png',

    // 树冠配色（供 wxml 内联 style 使用）
    c1: '#b9a5f2',
    c2: '#6d4fc4',
    c3: '#4a2f96',
    trunkColor: '#2b1b46',
    lightColor: '#7fe4ff',
    topperEmoji: '🎀',
    sceneBg: D.SCENES[0].bg,
    sceneProps: D.SCENES[0].props,
    sceneMoon: true,
    sceneSnow: false,

    // 装饰面板
    decorateTab: 'tree',
    panel: { decorate: false, name: false, bless: false, received: false, sent: false, detail: false, sign: false },

    // 我的资料
    ownerName: '',
    ownerAvatar: '',
    signDraft: '',

    // 挂祝福
    blessCat: 'all',
    visibleOrnaments: D.ORNAMENTS,
    blessGift: 'cat',
    smartQuestion: '',
    blessContent: '',
    blessPrivate: false,
    blessSign: '',
    blessCount: 0,

    // 空状态引导
    showGuide: true,

    // 收到的祝福
    receivedCollapsed: true,
    receivedList: [],
    treeOrnaments: [],
    notifyEnabled: false,

    // 已送达
    sentBlessings: [],

    // 详情
    activeIndex: -1,
    activeBlessing: null,

    // 我的树全景
    showMyTreeFull: false,

    posterPath: ''
  },

  noop() {},

  onLoad(options) {
    this._applyLocalUser()
    const treeCode = options && options.treeCode ? String(options.treeCode).toUpperCase() : ''
    if (treeCode) this.loadTree(treeCode)
    else this.loadMyTree()
    this._startCountdown()
    this._updateSmartQuestion()
  },

  onShow() {
    this._startCountdown()
  },

  onHide() { this._clearCountdown() },
  onUnload() { this._clearCountdown() },

  onPullDownRefresh() {
    const done = () => wx.stopPullDownRefresh()
    const p = (this.data.tree && this.data.tree.treeCode)
      ? this.loadTree(this.data.tree.treeCode)
      : this.loadMyTree()
    Promise.resolve(p).then(done).catch(done)
  },

  /* ---------------- 基础工具 ---------------- */

  _applyLocalUser() {
    const user = (app.ensureLocalUser && app.ensureLocalUser()) || wx.getStorageSync('user_info') || {}
    const avatar = user.customAvatar || user.avatarUrl || ''
    this.setData({
      ownerName: user.nickName || '',
      ownerAvatar: avatar,
      blessSign: user.nickName || ''
    })
  },

  _startCountdown() {
    this._clearCountdown()
    const tick = () => {
      const remain = REVEAL_AT - Date.now()
      if (remain <= 0) {
        this.setData({ countdownDays: '0', countdownText: '已拆封', revealed: true })
        return
      }
      const days = Math.floor(remain / 86400000)
      const hours = Math.floor((remain % 86400000) / 3600000)
      const minutes = Math.floor((remain % 3600000) / 60000)
      const seconds = Math.floor((remain % 60000) / 1000)
      const p = n => (n < 10 ? '0' + n : '' + n)
      this.setData({
        countdownDays: String(days),
        countdownText: `${days}天 ${p(hours)}:${p(minutes)}:${p(seconds)}`,
        revealed: false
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

  _updateSmartQuestion() {
    const name = (this.data.tree && this.data.tree.ownerName) || this.data.ownerName || 'TA'
    this.setData({ smartQuestion: D.pickSmartQuestion(name) })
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

  /* ---------------- 主题同步 ---------------- */

  _syncTheme(patch) {
    const theme = D.findTheme(patch.treeTheme)
    const scene = D.findScene(patch.scene)
    const topper = D.findTopper(patch.topper)
    this.setData({
      treeArt: '/image/xmas/tree_' + (theme.key || 'violet') + '.png',
      c1: theme.c1, c2: theme.c2, c3: theme.c3,
      trunkColor: theme.trunk,
      lightColor: theme.lights,
      topperEmoji: topper.emoji,
      sceneBg: scene.bg,
      sceneProps: scene.props,
      sceneMoon: !!scene.moon,
      sceneSnow: !!scene.snow
    })
  },

  _applyTreeData(tree, isOwner) {
    if (!tree) return
    const patch = {
      stage: isOwner ? 'mine' : 'visitor',
      tree,
      blessings: tree.blessings || [],
      isOwner,
      selTheme: tree.treeTheme || 'violet',
      selScene: tree.scene || 'dusk',
      selTopper: tree.topper || 'bow',
      ownerName: tree.ownerName || this.data.ownerName,
      ownerAvatar: tree.ownerAvatar || this.data.ownerAvatar,
      notifyEnabled: !!tree.notifyEnabled
    }
    this.setData(patch)
    this._syncTheme({ treeTheme: patch.selTheme, scene: patch.selScene, topper: patch.selTopper })
    this._updateSmartQuestion()
    this._rebuildReceived()
  },

  /* ---------------- 数据加载 ---------------- */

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

  _rebuildReceived() {
    const slots = D.ORNAMENT_SLOTS
    const max = D.MAX_TREE_ORNAMENTS
    const raw = this.data.blessings || []
    // 树最多展示 max 个挂件：第一个（最显眼的）+ 最后 max-1 个
    let visible = raw.map((b, i) => ({ item: b, index: i }))
    if (visible.length > max) {
      visible = [visible[0]].concat(visible.slice(-(max - 1)))
    }
    const ornaments = visible.map((entry, slotIndex) => {
      const slot = slots[slotIndex % slots.length]
      const cycle = Math.floor(slotIndex / slots.length)
      const shift = cycle === 0 ? 0 : (cycle % 2 === 1 ? 2 : -2)
      return {
        index: entry.index,
        giftEmoji: (D.findOrnament(entry.item.gift) || {}).emoji || '🎁',
        fromName: entry.item.fromName || '匿名朋友',
        x: slot.x + shift,
        y: slot.y + shift * 0.6,
        z: 8 + (slotIndex % 4)
      }
    })
    const list = raw.map((b, i) => {
      const orn = D.findOrnament(b.gift)
      return Object.assign({}, b, {
        index: i,
        giftEmoji: (orn || {}).emoji || '🎁',
        giftLabel: (orn || {}).label || '挂件',
        timeText: formatTime(b.createdAt)
      })
    })
    this.setData({ receivedList: list, treeOrnaments: ornaments })
  },

  /* ---------------- 面板 ---------------- */

  _openPanel(name) {
    const panel = Object.assign({}, this.data.panel)
    Object.keys(panel).forEach(k => { panel[k] = false })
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

  onSelectTheme(e) {
    const key = e.currentTarget.dataset.key
    const theme = D.findTheme(key)
    this.setData({
      selTheme: key,
      treeArt: '/image/xmas/tree_' + (theme.key || 'violet') + '.png',
      c1: theme.c1, c2: theme.c2, c3: theme.c3,
      trunkColor: theme.trunk, lightColor: theme.lights
    })
  },

  onSelectScene(e) {
    const key = e.currentTarget.dataset.key
    const scene = D.findScene(key)
    this.setData({
      selScene: key,
      sceneBg: scene.bg,
      sceneProps: scene.props,
      sceneMoon: !!scene.moon,
      sceneSnow: !!scene.snow
    })
  },

  onSelectTopper(e) {
    const key = e.currentTarget.dataset.key
    const topper = D.findTopper(key)
    this.setData({ selTopper: key, topperEmoji: topper.emoji })
  },

  onRandomStyle() {
    const pickOne = list => list[Math.floor(Math.random() * list.length)]
    const theme = pickOne(D.TREE_THEMES)
    const scene = pickOne(D.SCENES)
    const topper = pickOne(D.TOPPERS)
    this.setData({ selTheme: theme.key, selScene: scene.key, selTopper: topper.key })
    this._syncTheme({ treeTheme: theme.key, scene: scene.key, topper: topper.key })
    wx.showToast({ title: '随机搭配好啦', icon: 'none' })
  },

  onConfirmDecorate() {
    this._closePanel('decorate')
    this._openPanel('name')
  },

  async onSaveStyle() {
    const result = await this._call('updateStyle', {
      treeTheme: this.data.selTheme,
      scene: this.data.selScene,
      topper: this.data.selTopper
    }, '保存成功')
    if (!result) return
    this._applyTreeData(result.data, true)
    this._closePanel('decorate')
  },

  /* ---------------- 种树 ---------------- */

  onGoPlant() {
    this._openPanel('decorate')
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
      treeTheme: this.data.selTheme,
      scene: this.data.selScene,
      topper: this.data.selTopper
    }, '种好啦')
    if (!result) return
    this._applyTreeData(result.data, true)
    this._closePanel('name')
  },

  /* ---------------- 挂祝福 ---------------- */

  onCloseGuide() {
    this.setData({ showGuide: false })
  },

  onGoBless() {
    if (!this.data.tree) return
    this.setData({ blessContent: '', blessCount: 0, blessPrivate: false })
    this._updateSmartQuestion()
    this._openPanel('bless')
  },

  onBlessCatTap(e) {
    const cat = e.currentTarget.dataset.cat
    this.setData({ blessCat: cat, visibleOrnaments: D.ornamentsByCat(cat) })
  },

  onBlessGiftTap(e) {
    this.setData({ blessGift: e.currentTarget.dataset.key })
  },

  onBlessContentInput(e) {
    const value = e.detail.value || ''
    this.setData({ blessContent: value, blessCount: value.length })
  },

  onBlessSignInput(e) {
    this.setData({ blessSign: e.detail.value })
  },

  onTogglePrivate() {
    this.setData({ blessPrivate: !this.data.blessPrivate })
  },

  onChangeQuestion() {
    const name = (this.data.tree && this.data.tree.ownerName) || this.data.ownerName || 'TA'
    this.setData({ smartQuestion: D.pickSmartQuestion(name) })
  },

  onRandomBlessing() {
    const text = D.pickRandomBlessing()
    this.setData({ blessContent: text, blessCount: text.length })
  },

  async onSubmitBless() {
    const content = String(this.data.blessContent || '').trim()
    if (!content) {
      wx.showToast({ title: '写句祝福再挂上去吧', icon: 'none' })
      return
    }
    const tree = this.data.tree
    if (!tree) return
    const isSelf = this.data.isOwner
    const result = await this._call('addBlessing', {
      treeCode: tree.treeCode,
      fromName: String(this.data.blessSign || '').trim() || (isSelf ? (this.data.ownerName || '我') : '匿名朋友'),
      fromAvatar: this.data.ownerAvatar,
      content,
      gift: this.data.blessGift,
      privateOnly: this.data.blessPrivate
    }, '挂上去啦')
    if (!result) return
    this._closePanel('bless')
    await this.loadTree(tree.treeCode)
    if (!isSelf) {
      this.setData({ blessContent: '', blessCount: 0 })
    }
  },

  /* ---------------- 收到的祝福 ---------------- */

  onOpenReceived() {
    this._rebuildReceived()
    this._openPanel('received')
  },

  onToggleCollapse() {
    this.setData({ receivedCollapsed: !this.data.receivedCollapsed })
  },

  async onToggleNotify() {
    const next = !this.data.notifyEnabled
    const result = await this._call('setNotify', { enabled: next }, next ? '已开启提醒' : '已关闭提醒')
    if (!result) return
    this.setData({ notifyEnabled: next })
  },

  onTapTreeBlessing(e) {
    const index = Number(e.currentTarget.dataset.index)
    if (!Number.isInteger(index) || index < 0) return
    const blessing = this.data.blessings[index]
    if (!blessing) return
    this.setData({ activeIndex: index }, () => {
      this._applyActiveBlessing()
      this._openPanel('detail')
    })
  },

  _applyActiveBlessing() {
    const index = this.data.activeIndex
    const blessing = this.data.blessings[index]
    if (!blessing) {
      this._closePanel('detail')
      return
    }
    const orn = D.findOrnament(blessing.gift)
    this.setData({
      activeBlessing: Object.assign({}, blessing, {
        giftEmoji: (orn || {}).emoji || '🎁',
        giftLabel: (orn || {}).label || '挂件',
        titleName: `${blessing.fromName}挂的${(orn || {}).label || '挂件'}`,
        revealed: !blessing.locked
      })
    })
  },

  onPrevBlessing() {
    const index = this.data.activeIndex
    if (index <= 0) return
    this.setData({ activeIndex: index - 1 }, () => this._applyActiveBlessing())
  },

  onNextBlessing() {
    const index = this.data.activeIndex
    if (index < 0 || index >= this.data.blessings.length - 1) return
    this.setData({ activeIndex: index + 1 }, () => this._applyActiveBlessing())
  },

  async onGoBlessSender() {
    const blessing = this.data.activeBlessing
    if (!blessing || !blessing.fromOpenid || !this.data.tree) {
      wx.showToast({ title: 'TA还没有种树', icon: 'none' })
      return
    }
    const result = await this._call('senderTree', {
      treeCode: this.data.tree.treeCode,
      openid: blessing.fromOpenid
    }, '', [404])
    if (!result || result.code === 404 || !result.data || !result.data.treeCode) {
      wx.showToast({ title: 'TA还没有种树', icon: 'none' })
      return
    }
    this._closePanel('detail')
    wx.navigateTo({ url: `/pages/christmas/index?treeCode=${result.data.treeCode}` })
  },

  /* ---------------- 已送达 ---------------- */

  async onViewSentBlessings() {
    this._openPanel('sent')
    const result = await this._call('sentBlessings')
    if (!result) return
    const list = Array.isArray(result.data) ? result.data : []
    this.setData({
      sentBlessings: list.map(item => Object.assign({}, item, {
        timeText: formatTime(item.createdAt),
        giftEmoji: (D.findOrnament(item.gift) || {}).emoji || '🎁'
      }))
    })
  },

  onOpenSentTree(e) {
    const code = e.currentTarget.dataset.code
    if (!code) return
    this._closePanel('sent')
    if (this.data.tree && this.data.tree.treeCode === code) return
    wx.navigateTo({ url: `/pages/christmas/index?treeCode=${code}` })
  },

  /* ---------------- 我的树 / 全景 ---------------- */

  onGoMyTree() {
    if (!this.data.tree) {
      this.setData({ stage: 'landing' })
      return
    }
    this.setData({ showMyTreeFull: true })
  },

  onCloseMyTree() {
    this.setData({ showMyTreeFull: false })
  },

  onOpenDecorate() {
    this._openPanel('decorate')
  },

  onOpenSign() {
    this.setData({ signDraft: this.data.ownerName })
    this._openPanel('sign')
  },

  onSignInput(e) {
    this.setData({ signDraft: e.detail.value })
  },

  async onSaveSign() {
    const name = String(this.data.signDraft || '').trim()
    if (!name) {
      wx.showToast({ title: '昵称不能为空', icon: 'none' })
      return
    }
    const result = await this._call('updateProfile', { ownerName: name }, '已更新')
    if (!result) return
    this._applyTreeData(result.data, true)
    this._closePanel('sign')
  },

  /* ---------------- 分享 ---------------- */

  onShareAppMessage() {
    const tree = this.data.tree
    if (!tree) {
      return {
        title: '种一棵圣诞树，平安夜一起拆祝福 🎄',
        path: '/pages/christmas/index',
        imageUrl: this.data.posterPath || ''
      }
    }
    return {
      title: `${tree.ownerName}的圣诞树，等你来挂个祝福 🎄`,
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
      return true
    } catch (e) {
      const msg = (e && (e.errMsg || e.message)) || ''
      console.error('[christmas] 海报生成失败:', e)
      let title = '海报生成失败'
      if ((e && e.errno === 112) || /privacy agreement/i.test(msg)) title = '相册权限未声明'
      else if (/auth deny|authorize/i.test(msg)) title = '请授权相册权限'
      wx.showToast({ title, icon: 'none' })
      return false
    }
  },

  async onShareToMoments() {
    if (typeof wx.showShareMenu === 'function') {
      wx.showShareMenu({ withShareTicket: true, menus: ['shareAppMessage', 'shareTimeline'], fail: () => {} })
    }
    const saved = await this.onSavePoster()
    if (!saved) return
    wx.showModal({
      title: '海报已保存',
      content: '海报已存入相册，点击右上角“···”选择“分享到朋友圈”即可发布。',
      confirmText: '知道了',
      showCancel: false
    })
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
                  if (!modal.confirm) { reject(new Error('用户拒绝相册权限')); return }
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
          bg.addColorStop(0, '#3a2350')
          bg.addColorStop(0.6, '#1c1233')
          bg.addColorStop(1, '#0b0720')
          ctx.fillStyle = bg
          ctx.fillRect(0, 0, width, height)

          ctx.fillStyle = 'rgba(255,255,255,0.8)'
          for (let i = 0; i < 80; i++) {
            const x = Math.random() * width
            const y = Math.random() * height * 0.75
            const r = Math.random() * 1.8 + 0.4
            ctx.beginPath()
            ctx.arc(x, y, r, 0, Math.PI * 2)
            ctx.fill()
          }

          const cx = width / 2
          const top = height * 0.24
          const layerH = height * 0.14
          const widths = [width * 0.2, width * 0.3, width * 0.4, width * 0.52]
          for (let i = 0; i < widths.length; i++) {
            const w = widths[i]
            const y = top + i * layerH * 0.76
            const grad = ctx.createLinearGradient(0, y, 0, y + layerH)
            grad.addColorStop(0, this.data.c1)
            grad.addColorStop(1, this.data.c3)
            ctx.fillStyle = grad
            ctx.beginPath()
            ctx.moveTo(cx, y)
            ctx.lineTo(cx + w, y + layerH)
            ctx.lineTo(cx - w, y + layerH)
            ctx.closePath()
            ctx.fill()
            ctx.strokeStyle = 'rgba(255,255,255,0.9)'
            ctx.lineWidth = width * 0.018
            ctx.stroke()
          }
          ctx.fillStyle = this.data.trunkColor
          ctx.fillRect(cx - width * 0.022, top + layerH * 3.1, width * 0.044, height * 0.06)

          ctx.fillStyle = this.data.lightColor
          for (let i = 0; i < 26; i++) {
            const row = i % 4
            const w = widths[row]
            const y = top + row * layerH * 0.76 + layerH * 0.45
            const span = w * 0.9
            const x = cx + (Math.sin(i * 1.7) * 0.5) * span
            ctx.beginPath()
            ctx.arc(x, y, width * 0.011, 0, Math.PI * 2)
            ctx.fill()
          }

          ctx.font = `${Math.round(width * 0.11)}px serif`
          ctx.textAlign = 'center'
          ctx.fillText(this.data.topperEmoji, cx, top - height * 0.015)

          ctx.fillStyle = '#fff6ee'
          ctx.font = `bold ${Math.round(width * 0.066)}px sans-serif`
          ctx.fillText(`${this.data.tree ? this.data.tree.ownerName : this.data.ownerName}的圣诞树`, cx, height * 0.79)
          ctx.font = `${Math.round(width * 0.036)}px sans-serif`
          ctx.fillStyle = '#ffd9c8'
          ctx.fillText(this.data.tree ? `树号 ${this.data.tree.treeCode}` : '平安夜 20:00 一起拆祝福', cx, height * 0.845)
          ctx.fillStyle = '#b9a8ff'
          ctx.font = `${Math.round(width * 0.03)}px sans-serif`
          ctx.fillText('发给朋友，请他来挂一份祝福', cx, height * 0.885)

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
              success: () => { wx.showToast({ title: '已保存到相册', icon: 'success' }); resolveSave() },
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

function pad(n) { return n < 10 ? '0' + n : '' + n }function formatTime(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
