// 云函数入口：获取当前用户的聊天会话列表（含已结束会话）
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const _ = db.command

const ROOM_COLLECTION = 'chat_rooms'
const UNREAD_COLLECTION = 'unread_counts'

async function getUnreadCounts(openid) {
  try {
    const res = await db.collection(UNREAD_COLLECTION).doc(openid).get()
    return (res.data && res.data.counts) || {}
  } catch (e) {
    return {}
  }
}

async function buildTempUrlMap(fileIDs) {
  const urlMap = {}
  const unique = [...new Set(fileIDs.filter(Boolean))]
  for (let i = 0; i < unique.length; i += 50) {
    const batch = unique.slice(i, i + 50)
    try {
      const res = await cloud.getTempFileURL({ fileList: batch })
      ;((res && res.fileList) || []).forEach((item) => {
        if (item && item.fileID && item.tempFileURL) {
          urlMap[item.fileID] = item.tempFileURL
        }
      })
    } catch (e) {
      console.warn('生成头像临时链接失败:', e)
    }
  }
  return urlMap
}

function messagePreview(message) {
  if (!message) return '暂无消息'
  if (message.type === 'image') return '[图片]'
  if (message.type === 'voice') return '[语音]'
  if (typeof message.content === 'string' && message.content.indexOf('cloud://') === 0) {
    return '[文件]'
  }
  const text = String(message.content || '').replace(/\s+/g, ' ')
  return text.length > 60 ? text.slice(0, 60) + '…' : text
}

exports.main = async (event, context) => {
  const openid = cloud.getWXContext().OPENID
  if (!openid) {
    return { code: 401, msg: '无法获取用户身份' }
  }

  const limit = Math.min(Math.max(Number(event.limit) || 50, 1), 100)
  const userID = event.userID || (event.userInfo && event.userInfo.userID) || ''

  try {
    const condition = {
      status: _.in([2, 3])
    }

    const conditions = [
      { ...condition, user1Openid: openid },
      { ...condition, user2Openid: openid }
    ]
    if (userID) {
      conditions.push({ ...condition, 'user1.userID': userID })
      conditions.push({ ...condition, 'user2.userID': userID })
    }

    const results = await Promise.all(
      conditions.map(item =>
        db.collection(ROOM_COLLECTION)
          .where(item)
          .orderBy('lastActiveTime', 'desc')
          .limit(limit)
          .get()
      )
    )

    const roomMap = new Map()
    results.forEach(res => {
      ;(res.data || []).forEach((room) => {
        roomMap.set(room._id, room)
      })
    })

    const rooms = [...roomMap.values()]
      .sort((a, b) => {
        const t1 = a.lastActiveTime ? new Date(a.lastActiveTime).getTime() : 0
        const t2 = b.lastActiveTime ? new Date(b.lastActiveTime).getTime() : 0
        return t2 - t1
      })
      .slice(0, limit)

    const customAvatars = []
    rooms.forEach((room) => {
      ;[room.user1, room.user2].forEach((user) => {
        if (user && typeof user.customAvatar === 'string' && user.customAvatar.indexOf('cloud://') === 0) {
          customAvatars.push(user.customAvatar)
        }
      })
    })
    const urlMap = await buildTempUrlMap(customAvatars)
    const unreadCounts = await getUnreadCounts(openid)

    const enriched = rooms.map((room) => {
      const iAmUser1 = room.user1Openid === openid ||
        !!(userID && room.user1 && room.user1.userID === userID)
      const me = iAmUser1 ? room.user1 : room.user2
      const other = iAmUser1 ? room.user2 : room.user1
      const messages = Array.isArray(room.messages) ? room.messages : []
      const last = messages.length ? messages[messages.length - 1] : null

      const lastFromMe = !!(
        last &&
        me &&
        last.from &&
        String(last.from.userID) === String(me.userID)
      )
      const speaker = lastFromMe ? '我' : (other && other.nickName) || ''
      const preview = messagePreview(last)
      const lastMessage = speaker ? `${speaker}: ${preview}` : preview

      const otherUser = other
        ? {
            userID: other.userID || '',
            nickName: other.nickName || '匿名用户',
            avatarUrl: other.customAvatar
              ? (urlMap[other.customAvatar] || other.avatarUrl || '')
              : (other.avatarUrl || '')
          }
        : null

      const lastMessageAt = last && last.sendTime ? new Date(last.sendTime).getTime() : 0
      const lastActiveAt = room.lastActiveTime ? new Date(room.lastActiveTime).getTime() : 0

      return {
        roomId: room._id,
        roomName: room.roomName || (otherUser && otherUser.nickName) || '聊天室',
        status: room.status,
        messageCount: messages.length,
        lastMessage,
        lastMessageAt,
        lastActiveAt,
        sortTs: Math.max(lastMessageAt, lastActiveAt),
        partnerKey: (otherUser && otherUser.userID) ||
          (iAmUser1 ? room.user2Openid : room.user1Openid) || room._id,
        otherUser
      }
    })

    // 按用户聚合：同一用户只保留最新一条会话，未读数共享
    const statsByPartner = new Map()
    const latestByPartner = new Map()

    enriched.forEach((item) => {
      const stats = statsByPartner.get(item.partnerKey) || { roomCount: 0, hasActive: false }
      stats.roomCount += 1
      if (item.status === 2) stats.hasActive = true
      statsByPartner.set(item.partnerKey, stats)

      const latest = latestByPartner.get(item.partnerKey)
      if (!latest || item.sortTs > latest.sortTs) {
        latestByPartner.set(item.partnerKey, item)
      }
    })

    const data = [...latestByPartner.values()]
      .map((item) => {
        const stats = statsByPartner.get(item.partnerKey) || { roomCount: 1, hasActive: false }
        return {
          roomId: item.roomId,
          roomName: item.roomName,
          status: stats.hasActive ? 2 : item.status,
          roomCount: stats.roomCount,
          unreadCount: Number(unreadCounts[item.partnerKey] || 0),
          lastMessage: item.lastMessage,
          lastMessageAt: item.lastMessageAt,
          lastActiveAt: item.lastActiveAt,
          sortTs: item.sortTs,
          otherUser: item.otherUser
        }
      })
      .sort((a, b) => b.sortTs - a.sortTs)
      .slice(0, limit)

    return {
      code: 0,
      msg: '获取成功',
      data
    }
  } catch (e) {
    console.error('获取聊天会话列表失败:', e)
    return {
      code: -1,
      msg: '获取失败',
      error: e.message || String(e)
    }
  }
}
