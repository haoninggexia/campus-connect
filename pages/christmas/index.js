// pages/christmas/index.js
// 圣诞树留言箱 —— 插画风复刻版
// 流程：种树 -> 选树/场景/树顶 -> 设昵称 -> 分享 -> 朋友挂祝福 -> 平安夜 20:00 统一拆封
const app = getApp()
const D = require('../../utils/xmas-data.js')

const REVEAL_AT = new Date('2026-12-24T20:00:00+08:00').getTime()
const TREE_CACHE_KEY = 'xmas_my_tree'

function localUserId() {
  try {
    const user = (app.ensureLocalUser && app.ensureLocalUser()) || wx.getStorageSync('user_info') || {}
    return user.userID || ''
  } catch (e) {
    return ''
  }
}

function readTreeCache() {
  try {
    const cache = wx.getStorageSync(TREE_CACHE_KEY)
    if (!cache || !cache.treeCode) return null
    if (cache.userID && cache.userID !== localUserId()) return null
    return cache
  } catch (e) {
    return null
  }
}

function writeTreeCache(tree) {
  if (!tree || !tree.treeCode) return
  try {
    wx.setStorageSync(TREE_CACHE_KEY, {
      userID: localUserId(),
      treeCode: tree.treeCode,
      tree,
      savedAt: Date.now()
    })
  } catch (e) {
    console.warn('[christmas] 缓存圣诞树失败:', e)
  }
}

function clearTreeCache() {
  try { wx.removeStorageSync(TREE_CACHE_KEY) } catch (e) {}
}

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
    loadError: false,
    keyboardHeight: 0,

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
    sceneArt: '/image/xmas/bg_dusk.jpg',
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

    // 朋友圈分享落地
    isFromShare: false,
    visitorWelcomed: false,

    // 朋友圈海报（带小程序码）
    posterPath: '',
    posterLoading: false,
    showPosterPreview: false
  },

  noop() {},

  // 小程序码走 scene，分享卡片走 treeCode；朋友圈小横条可能把参数放在 options.query 里
  _readTreeCode(options) {
    const query = (options && options.query) || {}
    let raw = (options && options.treeCode) || (options && options.scene) ||
      query.treeCode || query.scene || ''
    try { raw = decodeURIComponent(String(raw)) } catch (e) { raw = String(raw) }
    if (raw.indexOf('=') >= 0) {
      const m = raw.match(/(?:^|&)treeCode=([^&]+)/)
      raw = m ? m[1] : raw
    }
    return String(raw).toUpperCase().replace(/[^A-Z0-9]/g, '')
  },

  onLoad(options) {
    this._applyLocalUser()
    const treeCode = this._readTreeCode(options)
    const query = (options && options.query) || {}
    const fromShare = !!(options && (options.from === 'share' || options.scene || query.from === 'share' || query.scene))
    this.setData({ isFromShare: fromShare })
    if (treeCode) this.loadTree(treeCode)
    else this.loadMyTree()
    this._startCountdown()
    this._updateSmartQuestion()
  },

  onShow(options) {
    this._startCountdown()
    // 扫码热启动时页面实例可能被复用，只触发 onShow；此时必须按新的 treeCode 换树
    const query = (options && options.query) || {}
    const hasTreeCode = !!((options && options.treeCode) || query.treeCode)
    const raw = (options && options.treeCode) || (options && options.scene) || query.treeCode || query.scene
    if (raw === undefined || raw === null || raw === '') return
    const code = this._readTreeCode(options)
    // 系统场景值是 1xxx 数字，不是树号
    if (!code || (!hasTreeCode && /^\d{1,4}$/.test(code))) return
    if (this.data.tree && this.data.tree.treeCode === code) return
    this.loadTree(code)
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

  async _call(action, extra, successTip, silentCodes, returnRaw) {
    this._pendingCalls = (this._pendingCalls || 0) + 1
    this.setData({ loading: true })
    wx.showLoading({ title: '处理中...', mask: true })
    try {
      const res = await wx.cloud.callFunction({
        name: 'christmasTree',
        data: Object.assign({ action }, extra || {})
      })
      const result = (res && res.result) || {}
      if (result.code !== 0) {
        const silent = Array.isArray(silentCodes) && silentCodes.includes(result.code)
        if (!silent) wx.showToast({ title: result.msg || '操作失败', icon: 'none', duration: 2200 })
        if (returnRaw || silent) return result
        return null
      }
      if (successTip) wx.showToast({ title: successTip, icon: 'success' })
      return result
    } catch (e) {
      console.error('[christmas] 云函数调用失败:', e)
      wx.showToast({ title: '网络异常，请稍后再试', icon: 'none' })
      return returnRaw ? { code: -1, msg: '网络异常，请稍后再试' } : null
    } finally {
      this._pendingCalls = Math.max(0, (this._pendingCalls || 1) - 1)
      if (!this._pendingCalls) {
        wx.hideLoading()
        this.setData({ loading: false })
      }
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
      sceneArt: '/image/xmas/bg_' + (scene.key || 'dusk') + '.jpg',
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
    if (isOwner) writeTreeCache(Object.assign({}, tree, { isOwner: true }))
    else this._maybeWelcomeVisitor()
  },

  /* ---------------- 数据加载 ---------------- */

  async loadMyTree() {
    const result = await this._call('myTree', {}, '', [404, -1, 401], true)
    if (result && result.code === 0 && result.data) {
      this.setData({ loadError: false })
      this._applyTreeData(result.data, true)
      return
    }

    // 云端“没有树”不一定是事实：旧版云函数只认 _openid，抖动也可能返回失败。
    // 用本地缓存的树号再查一次，命中后仍视为同一用户的一棵树。
    const cache = readTreeCache()
    if (cache && cache.treeCode) {
      const byCode = await this._call('get', { treeCode: cache.treeCode }, '', [404, -1, 401], true)
      if (byCode && byCode.code === 0 && byCode.data) {
        this.setData({ loadError: false })
        this._applyTreeData(Object.assign({}, byCode.data, { isOwner: true }), true)
        return
      }
      if (byCode && byCode.code === 404) {
        clearTreeCache()
      } else if (cache.tree) {
        // 云端暂时不可用，展示上次成功保存的树和祝福，不引导重新种树
        this.setData({ loadError: true })
        this._applyTreeData(cache.tree, true)
        wx.showToast({ title: '暂时离线，显示已保存的树', icon: 'none' })
        return
      }
    }

    if (result && result.code === 404) {
      this.setData({ stage: 'landing', loadError: false })
      return
    }
    this.setData({ stage: 'loading', loadError: true })
    wx.showToast({ title: '暂时无法连接云端，已保留你的树', icon: 'none' })
  },

  async loadTree(treeCode) {
    const result = await this._call('get', { treeCode }, '', [404, -1, 401], true)
    if (result && result.code === 0 && result.data) {
      this.setData({ loadError: false })
      this._applyTreeData(result.data, !!result.data.isOwner)
      return
    }
    // 挂完祝福后刷新失败时保留当前页面，避免误判成“树丢了”
    if (this.data.tree && this.data.tree.treeCode === treeCode) {
      wx.showToast({ title: '祝福已保存，暂无法刷新', icon: 'none' })
      return
    }
    wx.showToast({ title: '没找到这棵树', icon: 'none' })
    this.setData({ stage: 'landing' })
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
    this.setData({ panel, keyboardHeight: 0 })
  },

  _closePanel(name) {
    const panel = Object.assign({}, this.data.panel)
    panel[name] = false
    this.setData({ panel, keyboardHeight: 0 })
  },

  // 键盘弹起时记录高度，底部面板整体上移，避免输入框被遮住
  onKeyboardHeightChange(e) {
    const height = (e && e.detail && e.detail.height) || 0
    this.setData({ keyboardHeight: height })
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
      sceneArt: '/image/xmas/bg_' + (scene.key || 'dusk') + '.jpg',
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
    // 已缓存过自己的树时不再走“种一棵”流程，防止误建第二棵
    const cache = readTreeCache()
    if (cache && cache.treeCode && !this.data.tree) {
      this.loadMyTree()
      return
    }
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
    if (this._creating) return
    const name = String(this.data.ownerName || '').trim()
    if (!name) {
      wx.showToast({ title: '填个昵称吧，朋友才认得出', icon: 'none' })
      return
    }
    this._creating = true
    let result
    try {
      result = await this._call('create', {
        ownerName: name,
        ownerAvatar: this.data.ownerAvatar,
        treeTheme: this.data.selTheme,
        scene: this.data.selScene,
        topper: this.data.selTopper
      })
    } finally {
      this._creating = false
    }
    if (!result) return
    this._applyTreeData(result.data, true)
    this._closePanel('name')
    wx.showToast({ title: result.reused ? '已找回你的树' : '种好啦', icon: 'success' })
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
    if (this._blessing) return
    const content = String(this.data.blessContent || '').trim()
    if (!content) {
      wx.showToast({ title: '写句祝福再挂上去吧', icon: 'none' })
      return
    }
    const tree = this.data.tree
    if (!tree) return
    const isSelf = this.data.isOwner
    this._blessing = true
    let result
    try {
      result = await this._call('addBlessing', {
        treeCode: tree.treeCode,
        fromName: String(this.data.blessSign || '').trim() || (isSelf ? (this.data.ownerName || '我') : '匿名朋友'),
        fromAvatar: this.data.ownerAvatar,
        content,
        gift: this.data.blessGift,
        privateOnly: this.data.blessPrivate
      }, '挂上去啦')
    } finally {
      this._blessing = false
    }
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
        id: item.id || item._id || item.treeCode,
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
    // 只有树主人才能把当前树当作“我的树”打开全景；
    // 访客（例如刚给朋友挂完祝福）必须重新进入自己的树，不能展示朋友的树。
    if (this.data.isOwner && this.data.tree) {
      this.setData({ showMyTreeFull: true })
      return
    }
    wx.reLaunch({ url: '/pages/christmas/index' })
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

  // 分享封面用包内插画树（稳定显示），不依赖本地临时海报路径
  _shareCover() {
    const key = (this.data.tree && this.data.tree.treeTheme) || this.data.selTheme || 'violet'
    return '/image/xmas/tree_' + key + '.png'
  },

  // 小程序码的 scene：有树绑树号，没树用固定邀请码
  _posterCodeScene() {
    const code = (this.data.tree && this.data.tree.treeCode) || 'INVITE'
    return String(code).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 32) || 'INVITE'
  },

  // 云函数生成小程序码 -> 云存储 fileID -> 临时 URL（按树号 + 小程序版本缓存）
  async _loadPosterCodeUrl() {
    const scene = this._posterCodeScene()
    // 体验版/开发版必须显式指定 envVersion，否则官方接口生成的码读不到 scene
    const envVersion = (app.globalData && app.globalData.envVersion) || 'release'
    if (this._posterCodeCache && this._posterCodeCache.scene === scene &&
        this._posterCodeCache.envVersion === envVersion) {
      return this._posterCodeCache.url
    }
    const res = await wx.cloud.callFunction({
      name: 'christmasTree',
      data: { action: 'getPosterCode', treeCode: scene, envVersion }
    })
    const result = (res && res.result) || {}
    if (result.code !== 0 || !result.fileID) {
      throw new Error(result.msg || '小程序码生成失败')
    }
    const urlRes = await wx.cloud.getTempFileURL({ fileList: [result.fileID] })
    const file = urlRes && urlRes.fileList && urlRes.fileList[0]
    const url = file && file.tempFileURL
    if (!url) throw new Error('小程序码地址获取失败')
    this._posterCodeCache = { scene, envVersion, url }
    return url
  },

  // 2d canvas 加载图片（包内图 / 云存储临时链接通用）
  _loadCanvasImage(canvas, src) {
    return new Promise((resolve, reject) => {
      const img = canvas.createImage()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('图片加载失败: ' + src))
      img.src = src
    })
  },

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath()
    ctx.moveTo(x + r, y)
    ctx.lineTo(x + w - r, y)
    ctx.quadraticCurveTo(x + w, y, x + w, y + r)
    ctx.lineTo(x + w, y + h - r)
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
    ctx.lineTo(x + r, y + h)
    ctx.quadraticCurveTo(x, y + h, x, y + h - r)
    ctx.lineTo(x, y + r)
    ctx.quadraticCurveTo(x, y, x + r, y)
    ctx.closePath()
  },

  onShareAppMessage() {
    const tree = this.data.tree
    if (!tree) {
      return {
        title: '种一棵圣诞树，平安夜一起拆祝福 🎄',
        path: '/pages/christmas/index',
        imageUrl: this._shareCover()
      }
    }
    const code = encodeURIComponent(tree.treeCode)
    return {
      title: `${tree.ownerName}的圣诞树，等你来挂个祝福 🎄`,
      // 同时带 scene，兼容部分版本只透传 scene 的入口
      path: `/pages/christmas/index?treeCode=${code}&scene=${code}&from=share`,
      imageUrl: this._shareCover()
    }
  },

  onShareTimeline() {
    const tree = this.data.tree
    const code = tree ? encodeURIComponent(tree.treeCode) : ''
    return {
      title: tree ? `${tree.ownerName}的圣诞树等你来挂祝福 🎄` : '种一棵圣诞树，平安夜一起拆祝福',
      query: tree ? `treeCode=${code}&scene=${code}&from=share` : 'from=share',
      imageUrl: this._shareCover()
    }
  },

  // 生成海报后弹出预览，用户确认再存相册（不再静默保存）
  async onSavePoster() {
    if (this.data.posterLoading) return false
    this.setData({ posterLoading: true })
    wx.showLoading({ title: '生成海报...', mask: true })
    try {
      await this._drawPoster()
      wx.hideLoading()
      this.setData({ posterLoading: false, showPosterPreview: true })
      return true
    } catch (e) {
      wx.hideLoading()
      const msg = (e && (e.errMsg || e.message)) || ''
      console.error('[christmas] 海报生成失败:', e)
      let title = '海报生成失败'
      if ((e && e.errno === 112) || /privacy agreement/i.test(msg)) title = '相册权限未声明'
      else if (/auth deny|authorize/i.test(msg)) title = '请授权相册权限'
      else if (/小程序码|云函数/.test(msg)) title = '请先部署 christmasTree 云函数'
      else if (/图片加载失败/.test(msg)) title = '海报素材加载失败'
      wx.showToast({ title, icon: 'none', duration: 2500 })
      this.setData({ posterLoading: false })
      return false
    }
  },

  // 微信无「直接调起朋友圈面板」的 API：海报存相册由用户发图，小横条走右上角菜单
  async onShareToMoments() {
    if (typeof wx.showShareMenu === 'function') {
      wx.showShareMenu({ menus: ['shareAppMessage', 'shareTimeline'], fail: () => {} })
    }
    const ok = await this.onSavePoster()
    if (!ok) {
      wx.showModal({
        title: '暂无法生成海报',
        content: '请先在开发者工具里右键 christmasTree 云函数 →「上传并部署：云端安装依赖」。小横条分享仍可用：点右上角「···」→「分享到朋友圈」。',
        confirmText: '知道了',
        showCancel: false
      })
    }
  },

  onClosePosterPreview() {
    this.setData({ showPosterPreview: false })
  },

  async onSavePosterToAlbum() {
    const temp = this.data.posterPath
    if (!temp) { wx.showToast({ title: '请先生成海报', icon: 'none' }); return }
    try {
      await this._ensureSavePermission()
      await new Promise((resolveSave, rejectSave) => {
        wx.saveImageToPhotosAlbum({ filePath: temp, success: resolveSave, fail: rejectSave })
      })
      wx.showToast({ title: '已保存到相册', icon: 'success' })
    } catch (e) {
      const msg = (e && (e.errMsg || e.message)) || ''
      console.error('[christmas] 海报保存失败:', e)
      wx.showToast({
        title: /auth deny|authorize|权限/.test(msg) ? '请授权相册权限' : '保存失败',
        icon: 'none'
      })
    }
  },

  // 访客从朋友圈点进来后的欢迎引导（只弹一次）
  _maybeWelcomeVisitor() {
    if (!this.data.isFromShare || this.data.visitorWelcomed) return
    const tree = this.data.tree
    if (!tree) return
    this.setData({ visitorWelcomed: true })
    wx.showModal({
      title: `${tree.ownerName}邀请你挂祝福 🎄`,
      content: '挑一个喜欢的挂件，写句话，挂到这棵树上。平安夜 20:00 一起拆开。',
      confirmText: '去挂祝福',
      cancelText: '稍后',
      success: (r) => { if (r.confirm) this.onGoBless() }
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

  // 把树上收到的祝福挂件画进海报，位置与页面树上的槽位一致
  _drawPosterOrnaments(ctx, box) {
    const list = this.data.blessings || []
    if (!box || !list.length) return
    const slots = D.ORNAMENT_SLOTS
    const max = Math.min(D.MAX_TREE_ORNAMENTS, slots.length)
    let visible = list.slice()
    if (visible.length > max) visible = [visible[0]].concat(visible.slice(-(max - 1)))

    const icon = Math.max(28, Math.round(box.w * 0.072))
    ctx.save()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `${icon}px sans-serif`
    visible.forEach((item, i) => {
      const slot = slots[i]
      const emoji = (D.findOrnament(item.gift) || {}).emoji || '🎁'
      const x = box.x + box.w * slot.x / 100
      const y = box.y + box.h * slot.y / 100
      ctx.fillStyle = 'rgba(255,255,255,0.9)'
      ctx.beginPath()
      ctx.arc(x, y, icon * 0.62, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#fff'
      ctx.fillText(emoji, x, y + 1)
    })
    ctx.restore()
  },

  // 把用户选择的场景渐变画到海报背景（解析 SCENES 里的 CSS linear-gradient）
  _applyPosterBackground(ctx, scene, width, height) {
    const css = (scene && scene.bg) || ''
    const match = String(css).match(/linear-gradient\(([^)]+)\)/)
    let gradient = null
    if (match) {
      const stops = match[1].split(',').map(s => s.trim()).slice(1).map(part => {
        const sm = part.match(/^(#[0-9a-fA-F]{3,8})\s+(\d+(?:\.\d+)?)%$/)
        return sm ? { color: sm[1], at: Number(sm[2]) / 100 } : null
      }).filter(Boolean)
      if (stops.length >= 2) {
        gradient = ctx.createLinearGradient(0, 0, 0, height)
        stops.forEach(stop => gradient.addColorStop(Math.min(1, Math.max(0, stop.at)), stop.color))
      }
    }
    if (!gradient) {
      gradient = ctx.createLinearGradient(0, 0, 0, height)
      gradient.addColorStop(0, '#3a2350')
      gradient.addColorStop(0.55, '#1c1233')
      gradient.addColorStop(1, '#0b0720')
    }
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, width, height)
  },

  // 场景细节：柔光、月亮、星空、雪地、灯塔小船，让海报背景更接近页面插画感
  _drawPosterScene(ctx, scene, width, height) {
    this._applyPosterBackground(ctx, scene, width, height)

    const halo = ctx.createRadialGradient(width / 2, height * 0.36, 20, width / 2, height * 0.36, width * 0.48)
    halo.addColorStop(0, 'rgba(255,238,214,0.30)')
    halo.addColorStop(1, 'rgba(255,238,214,0)')
    ctx.fillStyle = halo
    ctx.fillRect(0, 0, width, height)

    if (scene.moon) {
      const mx = width * 0.17
      const my = height * 0.15
      const mr = width * 0.07
      const mg = ctx.createRadialGradient(mx, my, mr * 0.5, mx, my, mr * 2.8)
      mg.addColorStop(0, 'rgba(255,246,214,0.55)')
      mg.addColorStop(1, 'rgba(255,246,214,0)')
      ctx.fillStyle = mg
      ctx.beginPath(); ctx.arc(mx, my, mr * 2.8, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#fff6d8'
      ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fill()
    }

    if (scene.props === 'stars' || scene.props === 'aurora') {
      for (let i = 0; i < 90; i++) {
        const x = (i * 137.5) % width
        const y = (i * 83.7 + 41) % (height * 0.62)
        const big = i % 9 === 0
        ctx.fillStyle = big ? 'rgba(255,247,210,0.95)' : 'rgba(255,255,255,0.7)'
        ctx.beginPath(); ctx.arc(x, y, big ? 2.2 : 1.1, 0, Math.PI * 2); ctx.fill()
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'
      ctx.lineWidth = 1.6
      for (let i = 0; i < 6; i++) {
        const x = width * (0.12 + i * 0.15)
        const y = height * (0.12 + (i % 3) * 0.13)
        const r = 8 + (i % 3) * 3
        ctx.beginPath()
        ctx.moveTo(x - r, y); ctx.lineTo(x + r, y)
        ctx.moveTo(x, y - r); ctx.lineTo(x, y + r)
        ctx.stroke()
      }
    }

    if (scene.props === 'aurora') {
      const aurora = ctx.createLinearGradient(0, height * 0.1, 0, height * 0.45)
      aurora.addColorStop(0, 'rgba(120,255,215,0)')
      aurora.addColorStop(0.5, 'rgba(120,255,215,0.22)')
      aurora.addColorStop(1, 'rgba(150,120,255,0)')
      ctx.fillStyle = aurora
      ctx.beginPath()
      ctx.moveTo(0, height * 0.18)
      ctx.quadraticCurveTo(width * 0.3, height * 0.38, width * 0.6, height * 0.2)
      ctx.quadraticCurveTo(width * 0.85, height * 0.08, width, height * 0.26)
      ctx.lineTo(width, 0); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill()
    }

    // 雪地
    const ground = ctx.createLinearGradient(0, height * 0.66, 0, height)
    ground.addColorStop(0, 'rgba(255,255,255,0)')
    ground.addColorStop(0.4, 'rgba(248,251,255,0.82)')
    ground.addColorStop(1, '#f1e9dc')
    ctx.fillStyle = ground
    ctx.beginPath()
    ctx.moveTo(0, height * 0.76)
    ctx.quadraticCurveTo(width * 0.5, height * 0.68, width, height * 0.77)
    ctx.lineTo(width, height); ctx.lineTo(0, height); ctx.closePath(); ctx.fill()

    // 暮色海岸：灯塔 + 小船
    if (scene.props === 'lighthouse') {
      const lx = width * 0.86
      const ly = height * 0.42
      ctx.fillStyle = '#fff7ed'
      ctx.fillRect(lx - 19, ly, 38, height * 0.22)
      ctx.fillStyle = '#d85b5b'
      for (let i = 0; i < 4; i++) ctx.fillRect(lx - 19, ly + height * 0.03 + i * height * 0.05, 38, height * 0.022)
      ctx.fillStyle = '#ffe9a8'
      ctx.beginPath(); ctx.arc(lx, ly - 10, 17, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#5b3a4a'
      ctx.beginPath(); ctx.moveTo(lx - 24, ly - 20); ctx.lineTo(lx, ly - 44); ctx.lineTo(lx + 24, ly - 20); ctx.closePath(); ctx.fill()
      const beam = ctx.createLinearGradient(lx, ly - 10, lx - width * 0.42, height * 0.3)
      beam.addColorStop(0, 'rgba(255,240,190,0.45)')
      beam.addColorStop(1, 'rgba(255,240,190,0)')
      ctx.fillStyle = beam
      ctx.beginPath(); ctx.moveTo(lx, ly - 10); ctx.lineTo(lx - width * 0.42, height * 0.24); ctx.lineTo(lx - width * 0.42, height * 0.42); ctx.closePath(); ctx.fill()

      const bx = width * 0.14
      const by = height * 0.73
      ctx.fillStyle = '#7b4a3a'
      ctx.beginPath(); ctx.moveTo(bx - 58, by); ctx.lineTo(bx + 58, by); ctx.lineTo(bx + 38, by + 26); ctx.lineTo(bx - 38, by + 26); ctx.closePath(); ctx.fill()
      ctx.strokeStyle = '#f7efe2'; ctx.lineWidth = 4
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by - 74); ctx.stroke()
      ctx.fillStyle = '#f6e5c8'
      ctx.beginPath(); ctx.moveTo(bx + 5, by - 70); ctx.lineTo(bx + 46, by - 14); ctx.lineTo(bx + 5, by - 14); ctx.closePath(); ctx.fill()
    }

    if (scene.snow || scene.props === 'falling' || scene.props === 'candy') {
      ctx.fillStyle = 'rgba(255,255,255,0.75)'
      for (let i = 0; i < 46; i++) {
        const x = (i * 97.3) % width
        const y = (i * 61.7 + 23) % (height * 0.72)
        ctx.beginPath(); ctx.arc(x, y, i % 5 === 0 ? 3 : 1.6, 0, Math.PI * 2); ctx.fill()
      }
    }
  },

  // 树木牌与星芒点缀
  _drawPosterTreeExtras(ctx, box) {
    if (!box) return
    const owner = (this.data.tree && this.data.tree.ownerName) || this.data.ownerName || '朋友'
    const spark = (x, y, r) => {
      ctx.strokeStyle = 'rgba(255,248,214,0.9)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(x - r, y); ctx.lineTo(x + r, y)
      ctx.moveTo(x, y - r); ctx.lineTo(x, y + r)
      ctx.stroke()
    }
    for (let i = 0; i < 12; i++) {
      const x = box.x + box.w * (0.2 + ((i * 0.173) % 0.6))
      const y = box.y + box.h * (0.28 + ((i * 0.137) % 0.5))
      spark(x, y, 5 + (i % 3) * 2)
    }

    const sw = 196
    const sh = 78
    const sx = box.x + box.w * 0.64
    const sy = box.y + box.h * 0.84
    ctx.save()
    ctx.fillStyle = 'rgba(0,0,0,0.18)'
    this._roundRect(ctx, sx + 5, sy + 7, sw, sh, 12); ctx.fill()
    ctx.fillStyle = '#a9764a'
    this._roundRect(ctx, sx, sy, sw, sh, 12); ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.38)'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.fillStyle = '#fff4dc'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold 25px sans-serif'
    ctx.fillText(`${owner}的树`, sx + sw / 2, sy + 29)
    ctx.font = '20px sans-serif'
    ctx.fillText(`收到 ${(this.data.blessings || []).length} 个`, sx + sw / 2, sy + 57)
    ctx.restore()
  },

  // 朋友圈海报：插画树 + 文案 + 真正的小程序码（长按识别直达对应树）
  _drawPoster() {
    return new Promise((resolve, reject) => {
      wx.createSelectorQuery().in(this).select('#poster').fields({ node: true, size: true }).exec(async (res) => {
        try {
          if (!res || !res[0] || !res[0].node) throw new Error('canvas node missing')
          const canvas = res[0].node
          const width = 750
          const height = 1200
          const dpr = wx.getSystemInfoSync().pixelRatio || 2
          canvas.width = width * dpr
          canvas.height = height * dpr
          const ctx = canvas.getContext('2d')
          ctx.scale(dpr, dpr)

          // 背景与用户选择的场景一致：优先使用手绘插画，失败时退回绘制版
          const scene = D.findScene((this.data.tree && this.data.tree.scene) || this.data.selScene)
          let sceneArt = null
          try { sceneArt = await this._loadCanvasImage(canvas, this.data.sceneArt) } catch (e) {
            console.warn('[christmas] 海报背景加载失败，使用绘制兜底:', e)
          }
          if (sceneArt) {
            const scale = Math.max(width / sceneArt.width, height / sceneArt.height)
            const sw = width / scale
            const sh = height / scale
            ctx.drawImage(sceneArt, (sceneArt.width - sw) / 2, (sceneArt.height - sh) / 2, sw, sh, 0, 0, width, height)
          } else {
            this._drawPosterScene(ctx, scene, width, height)
          }

          // 树：优先页面同款插画 PNG，失败时手绘兜底
          let treeImg = null
          let treeBox = null
          try { treeImg = await this._loadCanvasImage(canvas, this._shareCover()) } catch (e) {
            console.warn('[christmas] 海报树图加载失败，使用手绘兜底:', e)
          }
          if (treeImg) {
            const maxW = width * 0.86
            const maxH = height * 0.55
            const scale = Math.min(maxW / treeImg.width, maxH / treeImg.height)
            const w = treeImg.width * scale
            const h = treeImg.height * scale
            const treeX = (width - w) / 2
            const treeY = height * 0.08 + (maxH - h) / 2
            treeBox = { x: treeX, y: treeY, w, h }
            ctx.drawImage(treeImg, treeX, treeY, w, h)
            // 树顶装饰跟随用户选择，盖住树图自带的蝴蝶结
            ctx.font = `${Math.round(width * 0.075)}px sans-serif`
            ctx.textAlign = 'center'
            ctx.textBaseline = 'alphabetic'
            ctx.fillText(this.data.topperEmoji, width / 2, treeY + 8)
          } else {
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
              const y = top + row * layerH * 0.76 + layerH * 0.45
              const x = cx + Math.sin(i * 1.7) * 0.5 * widths[row] * 0.9
              ctx.beginPath()
              ctx.arc(x, y, width * 0.011, 0, Math.PI * 2)
              ctx.fill()
            }
            ctx.font = `${Math.round(width * 0.11)}px serif`
            ctx.textAlign = 'center'
            ctx.fillText(this.data.topperEmoji, cx, top - height * 0.015)
            treeBox = {
              x: cx - width * 0.52,
              y: top - height * 0.04,
              w: width * 1.04,
              h: layerH * 3.1 + height * 0.06 + height * 0.04
            }
          }
          this._drawPosterOrnaments(ctx, treeBox)
          this._drawPosterTreeExtras(ctx, treeBox)

          const tree = this.data.tree
          const owner = (tree && tree.ownerName) || this.data.ownerName || '朋友'
          const codeText = tree ? `树号 ${tree.treeCode}` : '平安夜 20:00 一起拆祝福'

          // 文案卡片
          ctx.fillStyle = 'rgba(10,8,26,0.6)'
          this._roundRect(ctx, 40, height * 0.66, width - 80, height * 0.30, 28)
          ctx.fill()

          ctx.textAlign = 'left'
          ctx.fillStyle = '#fff6ee'
          ctx.font = `bold ${Math.round(width * 0.066)}px sans-serif`
          ctx.fillText(owner + '的圣诞树', 76, height * 0.74)
          ctx.fillStyle = '#d9c9ff'
          ctx.font = `${Math.round(width * 0.03)}px sans-serif`
          ctx.fillText(codeText + ' · 平安夜一起拆封', 76, height * 0.79)
          ctx.fillStyle = '#ffd9c8'
          ctx.fillText('长按识别右边小程序码', 76, height * 0.845)
          ctx.fillText('来给我的树挂一份祝福', 76, height * 0.895)

          // 小程序码：失败清缓存重试一次，保证海报一定有码
          let codeImg = null
          for (let attempt = 0; attempt < 2 && !codeImg; attempt++) {
            try {
              if (attempt > 0) this._posterCodeCache = null
              const url = await this._loadPosterCodeUrl()
              codeImg = await this._loadCanvasImage(canvas, url)
            } catch (e) {
              console.warn('[christmas] 小程序码加载失败，重试:', e)
            }
          }
          if (!codeImg) throw new Error('小程序码生成失败，请确认云函数已部署')

          const size = width * 0.24
          const codeX = width - 76 - size
          // 下移小程序码，避免盖住卡片里的标题和说明文字
          const codeY = height * 0.77
          ctx.fillStyle = '#ffffff'
          this._roundRect(ctx, codeX, codeY, size, size + 34, 14)
          ctx.fill()
          ctx.drawImage(codeImg, codeX + 10, codeY + 10, size - 20, size - 20)
          ctx.fillStyle = '#5b3f9e'
          ctx.font = `bold ${Math.round(width * 0.026)}px sans-serif`
          ctx.textAlign = 'center'
          ctx.fillText('长按识别 · 来挂祝福', codeX + size / 2, codeY + size + 24)
          ctx.textAlign = 'left'

          const temp = await new Promise((resolveTemp, rejectTemp) => {
            wx.canvasToTempFilePath({
              canvas,
              success: r => resolveTemp(r.tempFilePath),
              fail: rejectTemp
            })
          })
          this.setData({ posterPath: temp })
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
