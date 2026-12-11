// 云函数：圣诞树留言箱
// 数据表：xmas_trees（树）、xmas_blessings（祝福）
// actions:
//   create | updateStyle | updateProfile | setNotify | get | myTree
//   | addBlessing | deleteBlessing | sentBlessings | senderTree
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()
const _ = db.command

const TREE_COLLECTION = 'xmas_trees'
const BLESS_COLLECTION = 'xmas_blessings'
const REVEAL_AT = new Date('2026-12-24T20:00:00+08:00').getTime()

const TREE_THEMES = ['violet', 'forest', 'blush', 'frost', 'amber', 'berry']
const SCENES = ['dusk', 'night', 'snow', 'forest', 'candy', 'aurora']
const TOPPERS = ['bow', 'star', 'heart', 'bell', 'candy', 'snow']
const ORNAMENT_KEYS = [
  'santa', 'hotpot', 'money', 'graduate', 'punch', 'capybara', 'eye', 'cat', 'pancake', 'puppy',
  'snowman', 'pumpkin', 'roast', 'sleep', 'rich', 'cry', 'thumb', 'brain', 'run', 'tea', 'fire', 'ghost',
  'love', 'lucky', 'coin', 'rabbit', 'moon', 'flower', 'cake', 'rainbow', 'star2', 'four',
  'gift', 'candle', 'letter', 'wine', 'scarf', 'mitten', 'bell2', 'candy2', 'snowman2', 'tree2'
]
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const MAX_BLESSINGS_PER_TREE = 200

async function ensureCollections() {
  for (const name of [TREE_COLLECTION, BLESS_COLLECTION]) {
    try {
      await db.createCollection(name)
    } catch (e) {
      const msg = (e && (e.errMsg || e.message)) || ''
      const exists = (e && e.errCode === -501001) || msg.includes('already exists') || msg.includes('已存在')
      if (!exists) throw e
    }
  }
}

function pick(list, value, fallback) {
  return list.includes(value) ? value : fallback
}

function cleanText(value, max) {
  return String(value || '').trim().replace(/\s+/g, ' ').slice(0, max)
}

function randomCode(length) {
  let out = ''
  for (let i = 0; i < length; i++) {
    out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]
  }
  return out
}

async function makeUniqueCode() {
  for (let i = 0; i < 12; i++) {
    const code = randomCode(6)
    const res = await db.collection(TREE_COLLECTION).where({ treeCode: code }).limit(1).get()
    if (!res.data || !res.data.length) return code
  }
  return `X${Date.now().toString(36).toUpperCase().slice(-5)}`
}

async function checkText(openid, text) {
  if (!text) return { pass: false, msg: '内容不能为空' }
  try {
    const res = await cloud.openapi.security.msgSecCheck({
      version: 2,
      openid,
      scene: 2,
      content: text
    })
    const suggest = (res && res.result && res.result.suggest) || ''
    if (suggest && suggest !== 'pass') {
      return { pass: false, msg: '内容包含违规信息，请修改后再试' }
    }
  } catch (e) {
    console.warn('[christmasTree] 文本安全检测异常，放行:', e && e.errMsg ? e.errMsg : e)
  }
  return { pass: true }
}

async function getTreeByCode(treeCode) {
  const res = await db.collection(TREE_COLLECTION).where({ treeCode }).limit(1).get()
  return (res.data && res.data[0]) || null
}

async function getMyTree(openid) {
  const res = await db.collection(TREE_COLLECTION).where({ _openid: openid }).limit(1).get()
  return (res.data && res.data[0]) || null
}

/**
 * 取祝福列表。
 * @param reveal 拆封时间已到（所有人可见）
 * @param isOwner 是否是树的主人（可见 privateOnly 内容）
 */
async function getBlessings(treeCode, reveal, isOwner) {
  const res = await db.collection(BLESS_COLLECTION)
    .where({ treeCode })
    .orderBy('createdAt', 'asc')
    .limit(MAX_BLESSINGS_PER_TREE)
    .get()
  const rows = res.data || []
  return rows.map(item => {
    const base = {
      id: item._id,
      fromOpenid: item.fromOpenid || '',
      fromName: item.fromName || '匿名朋友',
      fromAvatar: item.fromAvatar || '',
      gift: item.gift || 'cat',
      privateOnly: !!item.privateOnly,
      createdAt: item.createdAt || 0
    }
    // privateOnly：仅树的主人可见，且不受拆封时间限制
    const visible = reveal || (item.privateOnly && isOwner)
    if (visible) {
      base.content = item.content || ''
      base.locked = false
    } else {
      base.content = ''
      base.locked = true
    }
    return base
  })
}

function publicTree(tree, blessings) {
  return {
    treeCode: tree.treeCode,
    ownerName: tree.ownerName || '匿名主人',
    ownerAvatar: tree.ownerAvatar || '',
    treeTheme: tree.treeTheme || 'violet',
    scene: tree.scene || 'dusk',
    topper: tree.topper || 'bow',
    blessingCount: Number(tree.blessingCount || 0),
    notifyEnabled: !!tree.notifyEnabled,
    createdAt: tree.createdAt || 0,
    revealAt: REVEAL_AT,
    blessings: blessings || []
  }
}

exports.main = async (event = {}) => {
  const openid = cloud.getWXContext().OPENID
  if (!openid) return { code: 401, msg: '无法获取用户身份' }

  const action = event.action || 'get'

  try {
    await ensureCollections()

    if (action === 'create') {
      const existing = await getMyTree(openid)
      if (existing) {
        const blessings = await getBlessings(existing.treeCode, Date.now() >= REVEAL_AT, true)
        return { code: 0, msg: '已有圣诞树', data: publicTree(existing, blessings), reused: true }
      }

      const treeCode = await makeUniqueCode()
      const ownerName = cleanText(event.ownerName, 16) || '朋友'
      const data = {
        treeCode,
        ownerName,
        ownerAvatar: cleanText(event.ownerAvatar, 500),
        treeTheme: pick(TREE_THEMES, event.treeTheme, 'violet'),
        scene: pick(SCENES, event.scene, 'dusk'),
        topper: pick(TOPPERS, event.topper, 'bow'),
        blessingCount: 0,
        notifyEnabled: false,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        revealAt: REVEAL_AT
      }
      await db.collection(TREE_COLLECTION).add({ data })
      return { code: 0, msg: '种树成功', data: publicTree(data, []), reused: false }
    }

    if (action === 'updateStyle') {
      const tree = await getMyTree(openid)
      if (!tree) return { code: 404, msg: '你还没有种树' }
      const patch = {
        treeTheme: pick(TREE_THEMES, event.treeTheme, tree.treeTheme || 'violet'),
        scene: pick(SCENES, event.scene, tree.scene || 'dusk'),
        topper: pick(TOPPERS, event.topper, tree.topper || 'bow'),
        updatedAt: Date.now()
      }
      await db.collection(TREE_COLLECTION).doc(tree._id).update({ data: patch })
      const blessings = await getBlessings(tree.treeCode, Date.now() >= REVEAL_AT, true)
      return { code: 0, msg: '保存成功', data: publicTree(Object.assign({}, tree, patch), blessings) }
    }

    if (action === 'updateProfile') {
      const tree = await getMyTree(openid)
      if (!tree) return { code: 404, msg: '你还没有种树' }
      const patch = { updatedAt: Date.now() }
      if (event.ownerName !== undefined) patch.ownerName = cleanText(event.ownerName, 16) || tree.ownerName
      if (event.ownerAvatar !== undefined) patch.ownerAvatar = cleanText(event.ownerAvatar, 500)
      await db.collection(TREE_COLLECTION).doc(tree._id).update({ data: patch })
      const blessings = await getBlessings(tree.treeCode, Date.now() >= REVEAL_AT, true)
      return { code: 0, msg: '已更新', data: publicTree(Object.assign({}, tree, patch), blessings) }
    }

    if (action === 'setNotify') {
      const tree = await getMyTree(openid)
      if (!tree) return { code: 404, msg: '你还没有种树' }
      const enabled = !!event.enabled
      await db.collection(TREE_COLLECTION).doc(tree._id).update({
        data: { notifyEnabled: enabled, updatedAt: Date.now() }
      })
      return { code: 0, msg: enabled ? '已开启提醒' : '已关闭提醒', data: { enabled } }
    }

    if (action === 'get' || action === 'myTree') {
      const tree = action === 'myTree'
        ? await getMyTree(openid)
        : (event.treeCode ? await getTreeByCode(cleanText(event.treeCode, 12).toUpperCase()) : await getMyTree(openid))

      if (!tree) return { code: 404, msg: '还没有找到这棵树' }
      const isOwner = tree._openid === openid
      const reveal = Date.now() >= REVEAL_AT
      const blessings = await getBlessings(tree.treeCode, reveal, isOwner)
      const data = publicTree(tree, blessings)
      data.isOwner = isOwner
      return { code: 0, msg: '获取成功', data }
    }

    if (action === 'sentBlessings') {
      const res = await db.collection(BLESS_COLLECTION)
        .where({ fromOpenid: openid })
        .orderBy('createdAt', 'desc')
        .limit(100)
        .get()
      const rows = res.data || []
      const codes = Array.from(new Set(rows.map(item => item.treeCode).filter(Boolean)))
      const treeMap = {}
      if (codes.length) {
        const treeRes = await db.collection(TREE_COLLECTION)
          .where({ treeCode: _.in(codes) })
          .limit(codes.length)
          .get()
        ;(treeRes.data || []).forEach(tree => { treeMap[tree.treeCode] = tree })
      }
      const seen = {}
      const data = []
      rows.forEach(item => {
        const code = item.treeCode
        if (!code || seen[code]) return
        seen[code] = true
        const tree = treeMap[code]
        data.push({
          treeCode: code,
          ownerName: tree ? (tree.ownerName || '匿名主人') : '朋友',
          ownerAvatar: tree ? (tree.ownerAvatar || '') : '',
          gift: item.gift || 'cat',
          content: item.content || '',
          fromName: item.fromName || '匿名朋友',
          createdAt: item.createdAt || 0
        })
      })
      return { code: 0, msg: '获取成功', data }
    }

    if (action === 'senderTree') {
      const treeCode = cleanText(event.treeCode, 12).toUpperCase()
      const fromOpenid = cleanText(event.openid, 100)
      if (!treeCode || !fromOpenid) return { code: 400, msg: '参数错误' }

      const blessRes = await db.collection(BLESS_COLLECTION)
        .where({ treeCode, fromOpenid })
        .limit(1)
        .get()
      if (!blessRes.data || !blessRes.data.length) {
        return { code: 404, msg: '没找到这位朋友' }
      }

      const treeRes = await db.collection(TREE_COLLECTION)
        .where({ _openid: fromOpenid })
        .limit(1)
        .get()
      if (!treeRes.data || !treeRes.data.length) {
        return { code: 404, msg: 'TA还没有种树' }
      }
      const senderTree = treeRes.data[0]
      return {
        code: 0,
        msg: '获取成功',
        data: { treeCode: senderTree.treeCode, ownerName: senderTree.ownerName || '朋友' }
      }
    }

    if (action === 'addBlessing') {
      const treeCode = cleanText(event.treeCode, 12).toUpperCase()
      const tree = await getTreeByCode(treeCode)
      if (!tree) return { code: 404, msg: '这棵树不存在' }

      const content = cleanText(event.content, 1000)
      const checked = await checkText(openid, content)
      if (!checked.pass) return { code: 4001, msg: checked.msg }

      const gift = ORNAMENT_KEYS.includes(event.gift) ? event.gift : 'cat'
      const fromName = cleanText(event.fromName, 16) || '匿名朋友'
      const privateOnly = !!event.privateOnly
      const reveal = Date.now() >= REVEAL_AT
      const isSelf = tree._openid === openid

      // 给别人挂：每人每树只挂一次；写给自己可多次
      if (!isSelf && !privateOnly) {
        const existed = await db.collection(BLESS_COLLECTION)
          .where({ treeCode, fromOpenid: openid })
          .limit(1)
          .get()
        if (existed.data && existed.data.length) {
          return { code: 0, msg: '你已经挂过祝福啦', reused: true, data: { id: existed.data[0]._id } }
        }
      }

      const blessing = {
        treeCode,
        fromOpenid: openid,
        fromName,
        fromAvatar: cleanText(event.fromAvatar, 500),
        content,
        gift,
        privateOnly,
        createdAt: Date.now(),
        hiddenBeforeReveal: !reveal && !privateOnly,
        riskChecked: true
      }
      const addRes = await db.collection(BLESS_COLLECTION).add({ data: blessing })
      await db.collection(TREE_COLLECTION).doc(tree._id).update({
        data: { blessingCount: _.inc(1), updatedAt: Date.now() }
      })
      return {
        code: 0,
        msg: '祝福挂好啦',
        data: { id: addRes._id, treeCode, fromName, content, gift, privateOnly },
        reused: false
      }
    }

    if (action === 'deleteBlessing') {
      const id = cleanText(event.id, 40)
      if (!id) return { code: 400, msg: '参数错误' }
      const res = await db.collection(BLESS_COLLECTION).doc(id).get()
      const item = res && res.data
      if (!item) return { code: 404, msg: '祝福不存在' }
      if (item.fromOpenid !== openid) return { code: 403, msg: '不能删除别人的祝福' }
      const tree = await getTreeByCode(item.treeCode)
      await db.collection(BLESS_COLLECTION).doc(id).remove()
      if (tree) {
        await db.collection(TREE_COLLECTION).doc(tree._id).update({
          data: { blessingCount: _.inc(-1), updatedAt: Date.now() }
        })
      }
      return { code: 0, msg: '已删除' }
    }

    return { code: -1, msg: '未知操作' }
  } catch (e) {
    console.error('[christmasTree] 操作失败:', e)
    return { code: -1, msg: '操作失败，请稍后再试', error: (e && (e.errMsg || e.message)) || String(e) }
  }
}
