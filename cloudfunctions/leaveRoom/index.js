// 云函数入口文件
const cloud = require('wx-server-sdk')
cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})
const db = cloud.database()

/**
 * 离开聊天室
 * status=1（仅创建者1人）：删除房间
 * status=2（2人聊天中）：关闭会话但保留消息，房间变为status=3
 */
exports.main = async (event, context) => {
  const { roomId, userID } = event
  
  try {
    const roomRes = await db.collection('chat_rooms').doc(roomId).get()
    const room = roomRes.data
    
    if (!room) {
      return { code: -1, msg: '房间不存在' }
    }
    
    // 如果房间只有1人，删除房间
    if (room.status === 1) {
      await db.collection('chat_rooms').doc(roomId).remove()
      return { code: 0, msg: '离开成功' }
    }
    
    // 离线聊天：退出只关闭会话，保留消息用于异步查看
    if (room.status === 2) {
      await db.collection('chat_rooms').doc(roomId).update({
        data: {
          status: 3,
          closedAt: db.serverDate(),
          lastActiveTime: db.serverDate()
        }
      })
    }
    
    return { code: 0, msg: '离开成功' }
  } catch (e) {
    console.error('离开聊天室失败:', e)
    return {
      code: -1,
      msg: '离开失败',
      error: e.message
    }
  }
}
