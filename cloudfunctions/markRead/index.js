// 云函数入口：进入聊天室后清零该用户的未读消息数
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()

const UNREAD_COLLECTION = 'unread_counts'
const ROOM_COLLECTION = 'chat_rooms'

async function ensureUnreadCollection() {
  try {
    await db.createCollection(UNREAD_COLLECTION)
  } catch (e) {
    const message = (e && (e.errMsg || e.message)) || ''
    const exists = (e && e.errCode === -501001) ||
      message.indexOf('already exists') !== -1 ||
      message.indexOf('已存在') !== -1
    if (!exists) throw e
  }
}

exports.main = async (event, context) => {
  const openid = cloud.getWXContext().OPENID
  const roomId = event.roomId
  const userID = event.userID || ''

  if (!openid || !roomId) {
    return { code: 400, msg: '参数不完整' }
  }

  try {
    await ensureUnreadCollection()

    const roomRes = await db.collection(ROOM_COLLECTION).doc(roomId).get()
    const room = roomRes.data
    if (!room) {
      return { code: -1, msg: '房间不存在' }
    }

    const iAmUser1 = room.user1Openid === openid ||
      !!(userID && room.user1 && room.user1.userID === userID)
    const other = iAmUser1 ? room.user2 : room.user1
    const partnerID = other && other.userID

    if (!partnerID) {
      return { code: 0, msg: '无需处理' }
    }

    const key = `counts.${partnerID}`
    const doc = db.collection(UNREAD_COLLECTION).doc(openid)

    let res = { stats: { updated: 0 } }
    try {
      res = await doc.update({
        data: { [key]: 0, updateTime: db.serverDate() }
      })
    } catch (e) {
      res = { stats: { updated: 0 } }
    }

    if (!res || !res.stats || res.stats.updated === 0) {
      try {
        await db.collection(UNREAD_COLLECTION).add({
          data: {
            _id: openid,
            counts: { [partnerID]: 0 },
            updateTime: db.serverDate()
          }
        })
      } catch (e) {
        await doc.update({
          data: { [key]: 0, updateTime: db.serverDate() }
        }).catch(() => {})
      }
    }

    return { code: 0, msg: '已读' }
  } catch (e) {
    console.error('标记已读失败:', e)
    return { code: -1, msg: '标记已读失败', error: e.message || String(e) }
  }
}
