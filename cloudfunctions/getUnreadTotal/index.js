// 云函数入口：获取当前用户所有匹配用户的未读消息总数
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const UNREAD_COLLECTION = 'unread_counts'

exports.main = async (event, context) => {
  const openid = cloud.getWXContext().OPENID
  if (!openid) {
    return { code: 401, msg: '无法获取用户身份', total: 0 }
  }

  try {
    let counts = {}
    try {
      const res = await db.collection(UNREAD_COLLECTION).doc(openid).get()
      counts = (res.data && res.data.counts) || {}
    } catch (e) {
      counts = {}
    }

    let total = 0
    Object.keys(counts).forEach((key) => {
      const value = Number(counts[key])
      if (Number.isFinite(value) && value > 0) {
        total += Math.floor(value)
      }
    })

    return { code: 0, msg: '获取成功', total }
  } catch (e) {
    console.error('获取未读总数失败:', e)
    return { code: -1, msg: '获取失败', total: 0, error: e.message || String(e) }
  }
}
