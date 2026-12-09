// 云函数入口：从已注册用户中随机匹配一个对象，创建离线聊天室
// action: register | find
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const _ = db.command

const USERS_COLLECTION = 'users'
const ROOM_COLLECTION = 'chat_rooms'

async function ensureCollections() {
  for (const name of [USERS_COLLECTION, ROOM_COLLECTION]) {
    try {
      await db.createCollection(name)
    } catch (e) {
      const message = (e && (e.errMsg || e.message)) || ''
      const exists = (e && e.errCode === -501001) ||
        message.indexOf('already exists') !== -1 ||
        message.indexOf('已存在') !== -1
      if (!exists) throw e
    }
  }
}

function normalizeUser(info, openid) {
  const user = info || {}
  return {
    userID: user.userID || openid,
    nickName: user.nickName || '匿名用户',
    avatarUrl: user.avatarUrl || '',
    customAvatar: user.customAvatar || '',
    gender: user.gender || '',
    university: user.university || ''
  }
}

function makeRoomId() {
  return `room_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

async function upsertRegisteredUser(openid, user) {
  const [byOpenid, byUserID] = await Promise.all([
    db.collection(USERS_COLLECTION).where({ _openid: openid }).limit(1).get(),
    db.collection(USERS_COLLECTION).where({ userID: user.userID }).limit(1).get()
  ])

  const existing = byOpenid.data[0] || byUserID.data[0] || null
  const data = {
    userID: user.userID,
    nickName: user.nickName,
    avatarUrl: user.avatarUrl,
    customAvatar: user.customAvatar,
    gender: user.gender,
    university: user.university,
    updateTime: db.serverDate()
  }

  if (existing) {
    await db.collection(USERS_COLLECTION).doc(existing._id).update({ data })
    return existing
  }

  await db.collection(USERS_COLLECTION).add({
    data: {
      _openid: openid,
      ...data,
      createTime: db.serverDate()
    }
  })
  return null
}

// 允许多会话，但避免同一个用户与同一伙伴重复建立进行中的聊天
async function hasActiveRoomWith(openid, userID, targetOpenid, targetUserID) {
  try {
    const conditions = [
      { status: 2, user1Openid: openid, user2Openid: targetOpenid },
      { status: 2, user1Openid: targetOpenid, user2Openid: openid }
    ]
    if (userID && targetUserID) {
      conditions.push({ status: 2, 'user1.userID': userID, 'user2.userID': targetUserID })
      conditions.push({ status: 2, 'user1.userID': targetUserID, 'user2.userID': userID })
    }

    const results = await Promise.all(
      conditions.map(condition =>
        db.collection(ROOM_COLLECTION).where(condition).limit(1).get()
      )
    )
    return results.some(res => res.data && res.data.length > 0)
  } catch (e) {
    console.warn('检查重复聊天失败，默认允许匹配:', e)
    return false
  }
}

function shuffle(list) {
  const arr = list.slice()
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

exports.main = async (event, context) => {
  const openid = cloud.getWXContext().OPENID
  if (!openid) {
    return { code: 401, msg: '无法获取用户身份' }
  }

  const action = event.action || 'find'
  const me = normalizeUser(event.userInfo, openid)

  try {
    await ensureCollections()

    if (action === 'register') {
      await upsertRegisteredUser(openid, me)
      return { code: 0, msg: '注册成功', data: me }
    }

    if (action === 'enable' || action === 'disable' || action === 'status') {
      return { code: 410, msg: '被匹配功能已下线' }
    }

    if (action === 'find') {
      await upsertRegisteredUser(openid, me)

      const res = await db.collection(USERS_COLLECTION)
        .orderBy('createTime', 'asc')
        .limit(100)
        .get()

      const candidates = shuffle(
        (res.data || []).filter((user) => {
          const userID = user.userID || ''
          const userOpenid = user._openid || ''
          return userID && userID !== me.userID && userOpenid !== openid
        })
      )

      if (candidates.length === 0) {
        return { code: 404, msg: '暂时没有可匹配的用户，请稍后再试' }
      }

      let partnerUser = null
      for (const candidate of candidates) {
        if (await hasActiveRoomWith(openid, me.userID, candidate._openid || '', candidate.userID)) {
          continue
        }
        partnerUser = candidate
        break
      }

      if (!partnerUser) {
        return { code: 404, msg: '暂无新的可匹配用户，请稍后再试' }
      }

      const partner = normalizeUser(partnerUser, partnerUser._openid || '')
      const roomId = makeRoomId()

      await db.collection(ROOM_COLLECTION).add({
        data: {
          _id: roomId,
          university: '',
          status: 2,
          roomName: `${me.nickName} · ${partner.nickName}`,
          user1: me,
          user2: partner,
          user1Openid: openid,
          user2Openid: partnerUser._openid || '',
          messages: [],
          createTime: db.serverDate(),
          lastActiveTime: db.serverDate(),
          matchType: 'registered'
        }
      })

      return {
        code: 0,
        msg: '匹配成功',
        data: {
          roomId,
          matchedUser: partner
        }
      }
    }

    return { code: -1, msg: '未知操作' }
  } catch (e) {
    console.error('匹配操作失败:', e)
    const detail = (e && (e.errMsg || e.message)) || String(e)
    return {
      code: -1,
      msg: `操作失败：${detail}`.slice(0, 60),
      error: detail
    }
  }
}
