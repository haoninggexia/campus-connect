// 云函数：圣诞树留言箱
// 数据表：xmas_trees（树）、xmas_blessings（祝福）
// actions: create | updateStyle | get | myTree | addBlessing
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()
const _ = db.command

const TREE_COLLECTION = 'xmas_trees'
const BLESS_COLLECTION = 'xmas_blessings'
const REVEAL_AT = new Date('2026-12-24T20:00:00+08:00').getTime()

const TREE_STYLES = ['green', 'white', 'round', 'layer', 'blue', 'pink', 'gold', 'wool']
const SCENE_STYLES = ['night', 'snow', 'city', 'sea', 'forest', 'aurora', 'candy', 'star', 'village', 'dream']
const TOPPER_STYLES = ['bow', 'star', 'santa', 'heart', 'candy', 'gift', 'snowman', 'bell']
const GIFT_STYLES = ['🎁', '❤️', '✨', '🍬', '🎄', '🌟', '☕', '🧧']
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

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

async function getBlessings(treeCode, reveal) {
  let query = db.collection(BLESS_COLLECTION).where({ treeCode })
  if (!reveal) query = db.collection(BLESS_COLLECTION).where({ treeCode, hiddenBeforeReveal: _.neq(true) })
  const res = await query.orderBy('createdAt', 'asc').limit(200).get()
  return (res.data || []).map(item => ({
    id: item._id,
    fromName: item.fromName || '匿名朋友',
    fromAvatar: item.fromAvatar || '',
    content: item.content || '',
    gift: item.gift || '🎁',
    createdAt: item.createdAt || 0
  }))
}

function publicTree(tree, blessings) {
  return {
    treeCode: tree.treeCode,
    ownerName: tree.ownerName || '匿名主人',
    ownerAvatar: tree.ownerAvatar || '',
    treeStyle: tree.treeStyle || 'pink',
    sceneStyle: tree.sceneStyle || 'night',
    topperStyle: tree.topperStyle || 'bow',
    blessingCount: Number(tree.blessingCount || 0),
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
        const blessings = await getBlessings(existing.treeCode, false)
        return { code: 0, msg: '已有圣诞树', data: publicTree(existing, blessings), reused: true }
      }

      const treeCode = await makeUniqueCode()
      const ownerName = cleanText(event.ownerName, 16) || '朋友'
      const treeStyle = pick(TREE_STYLES, event.treeStyle, 'pink')
      const sceneStyle = pick(SCENE_STYLES, event.sceneStyle, 'night')
      const topperStyle = pick(TOPPER_STYLES, event.topperStyle, 'bow')

      const data = {
        treeCode,
        ownerName,
        ownerAvatar: cleanText(event.ownerAvatar, 500),
        treeStyle,
        sceneStyle,
        topperStyle,
        blessingCount: 0,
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
        treeStyle: pick(TREE_STYLES, event.treeStyle, tree.treeStyle || 'pink'),
        sceneStyle: pick(SCENE_STYLES, event.sceneStyle, tree.sceneStyle || 'night'),
        topperStyle: pick(TOPPER_STYLES, event.topperStyle, tree.topperStyle || 'bow'),
        updatedAt: Date.now()
      }
      await db.collection(TREE_COLLECTION).doc(tree._id).update({ data: patch })
      const blessings = await getBlessings(tree.treeCode, false)
      return { code: 0, msg: '保存成功', data: publicTree(Object.assign({}, tree, patch), blessings) }
    }

    if (action === 'get' || action === 'myTree') {
      const tree = action === 'myTree'
        ? await getMyTree(openid)
        : (event.treeCode ? await getTreeByCode(cleanText(event.treeCode, 12).toUpperCase()) : await getMyTree(openid))

      if (!tree) return { code: 404, msg: '还没有找到这棵树' }
      const isOwner = tree._openid === openid
      const blessings = await getBlessings(tree.treeCode, isOwner && Date.now() >= REVEAL_AT)
      const data = publicTree(tree, blessings)
      data.isOwner = isOwner
      return { code: 0, msg: '获取成功', data }
    }

    if (action === 'addBlessing') {
      const treeCode = cleanText(event.treeCode, 12).toUpperCase()
      const tree = await getTreeByCode(treeCode)
      if (!tree) return { code: 404, msg: '这棵树不存在' }
      if (tree._openid === openid) return { code: 403, msg: '不能给自己挂祝福，快发给朋友吧' }

      const content = cleanText(event.content, 100)
      const checked = await checkText(openid, content)
      if (!checked.pass) return { code: 4001, msg: checked.msg }

      const existed = await db.collection(BLESS_COLLECTION)
        .where({ treeCode, fromOpenid: openid })
        .limit(1)
        .get()
      if (existed.data && existed.data.length) {
        return { code: 0, msg: '你已经挂过祝福啦', reused: true, data: { id: existed.data[0]._id } }
      }

      const gift = GIFT_STYLES.includes(event.gift) ? event.gift : '🎁'
      const fromName = cleanText(event.fromName, 16) || '匿名朋友'
      const blessing = {
        treeCode,
        fromOpenid: openid,
        fromName,
        fromAvatar: cleanText(event.fromAvatar, 500),
        content,
        gift,
        createdAt: Date.now(),
        hiddenBeforeReveal: false,
        riskChecked: true
      }
      const addRes = await db.collection(BLESS_COLLECTION).add({ data: blessing })
      await db.collection(TREE_COLLECTION).doc(tree._id).update({
        data: { blessingCount: _.inc(1), updatedAt: Date.now() }
      })
      return {
        code: 0,
        msg: '祝福挂好啦',
        data: { id: addRes._id, treeCode, fromName, content, gift },
        reused: false
      }
    }

    return { code: -1, msg: '未知操作' }
  } catch (e) {
    console.error('[christmasTree] 操作失败:', e)
    return { code: -1, msg: '操作失败，请稍后再试', error: (e && (e.errMsg || e.message)) || String(e) }
  }
}
