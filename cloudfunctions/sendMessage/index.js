// 云函数入口文件
const cloud = require('wx-server-sdk')
cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})
const db = cloud.database()
const _ = db.command

const UNREAD_COLLECTION = 'unread_counts'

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

async function incrementUnread(recipientOpenid, senderUserID) {
  if (!recipientOpenid || !senderUserID) return

  await ensureUnreadCollection()
  const key = `counts.${senderUserID}`
  const doc = db.collection(UNREAD_COLLECTION).doc(recipientOpenid)

  let res = { stats: { updated: 0 } }
  try {
    res = await doc.update({
      data: { [key]: _.inc(1), updateTime: db.serverDate() }
    })
  } catch (e) {
    res = { stats: { updated: 0 } }
  }

  if (!res || !res.stats || res.stats.updated === 0) {
    try {
      await db.collection(UNREAD_COLLECTION).add({
        data: {
          _id: recipientOpenid,
          counts: { [senderUserID]: 1 },
          updateTime: db.serverDate()
        }
      })
    } catch (e) {
      await doc.update({
        data: { [key]: _.inc(1), updateTime: db.serverDate() }
      }).catch(() => {})
    }
  }
}

function getRecipientOpenid(room, senderOpenid, senderUserID) {
  if (!room) return ''
  if (room.user1Openid === senderOpenid) return room.user2Openid || ''
  if (room.user2Openid === senderOpenid) return room.user1Openid || ''

  if (senderUserID && room.user1 && room.user1.userID === senderUserID) {
    return room.user2Openid || ''
  }
  if (senderUserID && room.user2 && room.user2.userID === senderUserID) {
    return room.user1Openid || ''
  }
  return ''
}

// ---- 微信官方内容安全 API ----

/**
 * 微信官方文本检测（同步）：security.msgSecCheck 2.0
 * @returns {Promise<{pass: boolean, suggest?: string}>}
 */
async function wechatCheckText(openid, content) {
  try {
    const res = await cloud.openapi.security.msgSecCheck({
      version: 2,
      openid: openid, // 用户需在近两小时访问过小程序
      scene: 2, // 1 资料 2 评论 3 论坛 4 社交日志
      content: String(content || '')
    })
    const suggest = (res && res.result && res.result.suggest) || ''
    console.log('[secCheck] msgSecCheck 结果:', JSON.stringify(res && res.result))
    return { pass: suggest === 'pass', suggest: suggest }
  } catch (e) {
    console.error('[secCheck] msgSecCheck 调用失败:', e)
    // 检测服务异常时保守处理：拒绝发送，避免漏放违规内容
    return { pass: false, error: true }
  }
}

// ---- 阿里云内容安全增强版（第三方风控）----

/**
 * 调用 alicloudSecCheck 云函数做阿里云文本审核
 * 未配置凭据/服务异常时保守放行（不阻断微信侧判定）
 */
async function getAliyunCheck(text) {
  try {
    const res = await cloud.callFunction({
      name: 'alicloudSecCheck',
      data: { text: text, service: 'chat_detection' }
    })
    const result = (res && res.result) || {}
    if (result.skipped) return { pass: true, skipped: true }
    return { pass: !!result.pass, labels: result.labels, riskLevel: result.riskLevel }
  } catch (e) {
    console.error('[secCheck] 阿里云检测调用失败:', e)
    return { pass: true, skipped: true, error: true }
  }
}

/**
 * 文本双重风控：微信官方 + 阿里云增强版 并行检测
 * 任一方判定违规即拒绝
 */
async function checkText(openid, content) {
  const [wxRes, aliRes] = await Promise.all([
    wechatCheckText(openid, content),
    getAliyunCheck(content)
  ])
  console.log('[secCheck] 微信:', JSON.stringify(wxRes), '阿里云:', JSON.stringify(aliRes))
  if (!wxRes.pass || !aliRes.pass) {
    let reason = 'wechat_block'
    if (!aliRes.pass) reason = 'aliyun_block'
    else if (wxRes.error) reason = 'wechat_error'
    else if (aliRes.error) reason = 'aliyun_error'
    return { pass: false, suggest: wxRes.suggest, reason: reason }
  }
  return { pass: true, suggest: wxRes.suggest }
}

/**
 * 多媒体内容安全检测（异步提交）：security.mediaCheckAsync 2.0
 * 检测结果由微信服务器异步推送到 secCheckCallback 云函数
 * @returns {Promise<string>} traceId 用于回调时定位消息
 */
async function submitMediaCheck(openid, fileID, mediaType) {
  // mediaCheckAsync 需要公网可访问的 url，先生成临时链接
  const res = await cloud.getTempFileURL({ fileList: [fileID] })
  const item = res && res.fileList && res.fileList[0]
  if (!item || !item.tempFileURL) {
    throw new Error('临时链接获取失败')
  }
  const checkRes = await cloud.openapi.security.mediaCheckAsync({
    version: 2,
    openid: openid,
    scene: 2, // 评论场景
    media_url: item.tempFileURL,
    media_type: mediaType // 1 音频（100ms~60s）；2 图片（≤10M）
  })
  if (!checkRes || !checkRes.traceId) {
    throw new Error('mediaCheckAsync 未返回 traceId: ' + JSON.stringify(checkRes))
  }
  console.log('[secCheck] mediaCheckAsync 已提交, traceId:', checkRes.traceId)
  return checkRes.traceId
}

/**
 * 发送消息到聊天室
 */
exports.main = async (event, context) => {
  const { roomId, message } = event
  const openid = cloud.getWXContext().OPENID

  console.log('sendMessage收到参数:', { roomId, message })
  console.log('位置信息详情:', message.location)

  try {
    const roomRes = await db.collection('chat_rooms').doc(roomId).get()
    const room = roomRes.data
    if (!room) {
      return { code: -1, msg: '房间不存在' }
    }

    // ---- 内容安全检测 ----
    let traceId = null

    if (message.type === 'text') {
      // 文本：微信 + 阿里云 双重风控，不通过直接拒绝
      const check = await checkText(openid, message.content)
      if (!check.pass) {
        let msg = '内容包含违规信息，无法发送'
        if (check.reason === 'aliyun_block') {
          msg = '内容经第三方安全检测存在风险，无法发送'
        } else if (check.reason === 'wechat_error' || check.reason === 'aliyun_error') {
          msg = '内容安全检测服务异常，请稍后再试'
        }
        return { code: 4001, msg: msg }
      }
    } else if (message.type === 'image' || message.type === 'voice') {
      // 图片/语音：提交异步检测，先入库标记 checking，违规结果由回调清除
      try {
        traceId = await submitMediaCheck(openid, message.content, message.type === 'voice' ? 1 : 2)
      } catch (e) {
        console.error('[secCheck] mediaCheckAsync 提交失败:', e)
        // 删除刚上传的文件，避免未检测文件残留
        try { await cloud.deleteFile({ fileList: [message.content] }) } catch (_) {}
        return {
          code: 4002,
          msg: '内容安全检测提交失败，请稍后再试'
        }
      }
    }

    const msgData = {
      from: message.from,
      content: message.content,
      sendTime: new Date(),
      type: message.type || 'text'
    }

    // 语音消息：保存时长（秒）
    if (message.type === 'voice' && message.duration) {
      msgData.duration = Math.max(1, Math.round(message.duration))
    }

    // 异步审核中的媒体消息：记录审核状态与 traceId，供回调定位
    if (traceId) {
      msgData.secStatus = 'checking'
      msgData.traceId = traceId
    }

    // 如果有位置信息，添加到消息中
    if (message.location && message.location.latitude && message.location.longitude) {
      msgData.location = message.location
      console.log('位置信息已添加到消息:', msgData.location)
    } else {
      console.log('位置信息无效或不存在')
    }

    console.log('准备添加消息:', msgData)

    // 更新房间消息列表
    await db.collection('chat_rooms').doc(roomId).update({
      data: {
        messages: _.push(msgData),
        lastActiveTime: db.serverDate()
      }
    })

    // 未读数按“对方用户”聚合：同一用户多个聊天室共用一个未读计数
    try {
      const recipientOpenid = getRecipientOpenid(room, openid, message.from && message.from.userID)
      await incrementUnread(recipientOpenid, message.from && message.from.userID)
    } catch (e) {
      console.warn('更新未读数失败:', e)
    }

    console.log('消息发送成功')

    return {
      code: 0,
      msg: '发送成功'
    }
  } catch (e) {
    console.error('发送消息失败:', e)
    return {
      code: -1,
      msg: '发送失败',
      error: e.message
    }
  }
}
