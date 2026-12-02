// 云函数入口：离线（异步）聊天室的匹配与“被匹配”状态
// action: enable | disable | status | find
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const _ = db.command

const POOL_COLLECTION = 'match_pool'
const ROOM_COLLECTION = 'chat_rooms'
const MATCH_DURATION = 24 * 60 * 60 * 1000

async function ensureCollections() {
  for (const name of [POOL_COLLECTION, ROOM_COLLECTION]) {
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

async function expireWaitingPools(now) {
  try {
    await db.collection(POOL_COLLECTION).where({
      status: 'waiting',
      expireAt: _.lte(new Date(now))
    }).update({
      data: {
        status: 'expired',
        updateTime: db.serverDate()
      }
    })
  } catch (e) {
    console.warn('清理过期被匹配状态失败:', e)
  }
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

async function getPool(openid) {
  try {
    const res = await db.collection(POOL_COLLECTION).doc(openid).get()
    return res.data || null
  } catch (e) {
    return null
  }
}

async function upsertPool(openid, data) {
  let updated = false
  try {
    const res = await db.collection(POOL_COLLECTION).doc(openid).update({ data })
    updated = !!(res && res.stats && res.stats.updated)
  } catch (e) {
    updated = false
  }

  if (updated) return

  try {
    await db.collection(POOL_COLLECTION).add({
      data: {
        _id: openid,
        createTime: db.serverDate(),
        ...data
      }
    })
  } catch (e) {
    const res = await db.collection(POOL_COLLECTION).doc(openid).update({ data })
    if (!res || !res.stats || !res.stats.updated) throw e
  }
}

async function closePool(openid) {
  try {
    await db.collection(POOL_COLLECTION).doc(openid).update({
      data: {
        status: 'closed',
        matchedWith: '',
        roomId: '',
        updateTime: db.serverDate()
      }
    })
  } catch (e) {
    // 文档不存在时无需处理
  }
}

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID

  if (!openid) {
    return { code: 401, msg: '无法获取用户身份' }
  }

  const action = event.action || 'status'
  const userID = (event.userInfo && event.userInfo.userID) || ''
  const now = Date.now()

  try {
    await ensureCollections()
    await expireWaitingPools(now)

    if (action === 'enable') {
      const userInfo = normalizeUser(event.userInfo, openid)
      const expireAt = now + MATCH_DURATION

      await upsertPool(openid, {
        status: 'waiting',
        userOpenid: openid,
        userInfo,
        expireAt: new Date(expireAt),
        matchedWith: '',
        roomId: '',
        matchedAt: null,
        matchCount: 0,
        updateTime: db.serverDate()
      })

      return {
        code: 0,
        msg: '被匹配已开启',
        data: { expireAt, userInfo }
      }
    }

    if (action === 'disable') {
      await closePool(openid)
      return { code: 0, msg: '被匹配已关闭' }
    }

    if (action === 'status') {
      const pool = await getPool(openid)
      let status = 'closed'
      let expireAt = 0
      let matchedCount = 0

      if (pool) {
        status = pool.status || 'closed'
        expireAt = pool.expireAt ? new Date(pool.expireAt).getTime() : 0
        matchedCount = pool.matchCount || 0

        // 旧版被匹配后状态会变成 matched；多会话模式下继续视为开启
        if (status === 'matched' && expireAt > now) {
          await db.collection(POOL_COLLECTION).doc(openid).update({
            data: { status: 'waiting', updateTime: db.serverDate() }
          })
          status = 'waiting'
        }
        if (status === 'waiting' && expireAt && expireAt <= now) {
          status = 'expired'
        }
      }

      return {
        code: 0,
        msg: '获取成功',
        data: {
          status,
          expireAt,
          matchedCount,
          matchedUser: pool && pool.userInfo ? pool.userInfo : null
        }
      }
    }

    if (action === 'find') {
      const candidateCondition = {
        status: 'waiting',
        userOpenid: _.neq(openid),
        expireAt: _.gt(new Date(now))
      }
      if (userID) {
        candidateCondition['userInfo.userID'] = _.neq(userID)
      }

      const candidatesRes = await db.collection(POOL_COLLECTION)
        .where(candidateCondition)
        .orderBy('createTime', 'asc')
        .limit(20)
        .get()

      const candidates = candidatesRes.data || []
      if (candidates.length === 0) {
        return { code: 404, msg: '暂时没有可匹配的用户，请稍后再试' }
      }

      const seeker = normalizeUser(event.userInfo, openid)
      const roomId = makeRoomId()
      let matchedCandidate = null
      let skippedDuplicate = 0

      for (const candidate of candidates) {
        const candidateUserID = candidate.userInfo && candidate.userInfo.userID
        if (await hasActiveRoomWith(openid, userID, candidate.userOpenid, candidateUserID)) {
          skippedDuplicate++
          continue
        }

        const claimRes = await db.collection(POOL_COLLECTION).where({
          _id: candidate._id,
          status: 'waiting',
          expireAt: _.gt(new Date(now))
        }).update({
          data: {
            status: 'waiting',
            matchedWith: openid,
            roomId,
            matchedAt: db.serverDate(),
            matchCount: _.inc(1),
            updateTime: db.serverDate()
          }
        })

        if (claimRes && claimRes.stats && claimRes.stats.updated === 1) {
          matchedCandidate = candidate
          break
        }
      }

      if (!matchedCandidate) {
        return {
          code: 404,
          msg: skippedDuplicate > 0
            ? '暂无新的可匹配用户，请稍后再试'
            : '刚刚被其他用户匹配，请再试一次'
        }
      }

      const partner = normalizeUser(matchedCandidate.userInfo, matchedCandidate.userOpenid)

      try {
        await db.collection(ROOM_COLLECTION).add({
          data: {
            _id: roomId,
            university: '',
            status: 2,
            roomName: `${seeker.nickName} · ${partner.nickName}`,
            user1: seeker,
            user2: partner,
            user1Openid: openid,
            user2Openid: matchedCandidate.userOpenid,
            messages: [],
            createTime: db.serverDate(),
            lastActiveTime: db.serverDate(),
            matchType: 'offline'
          }
        })
      } catch (e) {
        throw e
      }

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
