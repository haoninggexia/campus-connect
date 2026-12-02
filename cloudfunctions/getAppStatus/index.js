// 云函数入口文件：应用开放时间状态（方案 A + B）
// 以云数据库 app_config 配置为准，按【服务端时间】换算北京时间（UTC+8）判定是否在开放时段。
// 前端只负责展示，真正的放行判定以本函数返回的 isOpen 为准（客户端时间不可信）。
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()

// 集合不存在时自动创建（新环境或漏跑 initDB 时兜底）
async function ensureCollection() {
  try {
    await db.createCollection(CONFIG_COLLECTION)
    console.log(`[getAppStatus] 集合 ${CONFIG_COLLECTION} 创建成功`)
  } catch (e) {
    if (e.errCode === -501001 || (e.errMsg && e.errMsg.includes('already exists'))) {
      return // 已存在
    }
    throw e
  }
}

const CONFIG_COLLECTION = 'app_config'
const CONFIG_DOC_ID = 'open_time'

const DAY_MS = 24 * 60 * 60 * 1000
const BJ_OFFSET = 8 * 60 * 60 * 1000 // 北京时间相对 UTC 的偏移

// closed 页内容默认值：数据库未配置这些字段时使用，前端无需发版即可改用云端配置
const DEFAULT_MESSAGE = '我们打造了一个纯绿色同校交友平台，这绝不是又一个校园论坛，而是1对1在线聊天室，正在攻克第一所院校--山东医药技师学院！'
const DEFAULT_GROUP_TEXT = '请师哥师姐加入官方微信群，群人数达到一定数量后通知大家开放'
const DEFAULT_GROUP_TIP = '长按二维码可保存或识别'

const MAX_UNIVERSITIES = 30
const MAX_SCHOOL_NAME_LEN = 50

// 默认大学表格：数据库尚未配置时的初始列表，管理页可逐校编辑内容
const DEFAULT_UNIVERSITIES = [
  '山东中医药大学',
  '山东劳动职业技术学院',
  '山东圣翰财贸职业学院',
  '齐鲁工业大学',
  '山东女子学院',
  '山东师范大学',
  '山东工艺美术学院'
].map((name, i) => ({
  id: 'u' + (i + 1),
  name,
  groupText: `请师哥师姐加入${name}官方微信群，群人数达到一定数量后通知大家开放`
}))

function normalizeUniversities(list) {
  if (!Array.isArray(list)) return DEFAULT_UNIVERSITIES
  const out = []
  for (const item of list.slice(0, MAX_UNIVERSITIES)) {
    if (!item || typeof item !== 'object') continue
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, MAX_SCHOOL_NAME_LEN) : ''
    if (!name) continue
    out.push({
      id: typeof item.id === 'string' && item.id ? item.id : ('u' + (out.length + 1)),
      name,
      message: typeof item.message === 'string' ? item.message.slice(0, 200) : DEFAULT_MESSAGE,
      groupText: typeof item.groupText === 'string' ? item.groupText.slice(0, 200) : DEFAULT_GROUP_TEXT,
      groupTip: typeof item.groupTip === 'string' ? item.groupTip.slice(0, 100) : DEFAULT_GROUP_TIP,
      qrFileId: typeof item.qrFileId === 'string' ? item.qrFileId.trim().slice(0, 500) : '',
      showQr: item.showQr !== false
    })
  }
  return out
}

// 默认配置：每晚 21:00 - 23:00（北京时间），全周生效
// 数据库里还没有配置时会使用该默认值，保证功能开箱即用
const DEFAULT_CONFIG = {
  enabled: true,
  message: '',
  windows: [
    { days: [1, 2, 3, 4, 5, 6, 7], start: '21:00', end: '23:00' }
  ],
  datesOverride: {},
  groupText: DEFAULT_GROUP_TEXT,
  groupTip: DEFAULT_GROUP_TIP,
  qrFileId: '',
  showQr: true,
  universities: DEFAULT_UNIVERSITIES
}

// 短缓存：避免首页 3 秒轮询把云函数调用量打满
// 注意：getAvailableRooms 自带独立的 10 秒状态缓存，这里延长到 30 秒只影响
// sendMessage / enterRoom 内部不带 force 的嵌套调用，不改变房间列表的开门感知
let _cache = { at: 0, data: null }
const CACHE_TTL = 30 * 1000

function pad2(n) {
  return n < 10 ? '0' + n : '' + n
}

// "21:00" -> 分钟数
function parseHM(str) {
  if (typeof str !== 'string') return null
  const matched = str.trim().match(/^(\d{1,2}):(\d{1,2})$/)
  if (!matched) return null
  const hour = Number(matched[1])
  const minute = Number(matched[2])
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null
  return hour * 60 + minute
}

function normalizeWindow(win) {
  if (!win) return null
  const startMin = parseHM(win.start)
  const endMin = parseHM(win.end)
  if (startMin === null || endMin === null) return null
  return {
    start: win.start,
    end: win.end,
    startMin,
    endMin,
    crossDay: endMin <= startMin // 跨天时段，如 22:00 - 02:00
  }
}

// 时间戳 -> 北京时间字符串
function formatBJ(ts) {
  const d = new Date(ts + BJ_OFFSET)
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ` +
    `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`
}

// 北京时间当天 00:00 对应的“位移时间戳”（ts + BJ_OFFSET 后按天取整）
function bjDayStartShifted(ts) {
  return Math.floor((ts + BJ_OFFSET) / DAY_MS) * DAY_MS
}

function dateKeyOfShifted(shifted) {
  const d = new Date(shifted)
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`
}

// 取某一天生效的窗口（datesOverride 优先级最高）
function windowsOfDay(config, shiftedDayStart) {
  const dateKey = dateKeyOfShifted(shiftedDayStart)
  const weekday = new Date(shiftedDayStart).getUTCDay()
  const dayNumber = weekday === 0 ? 7 : weekday // 1=周一 ... 7=周日

  const override = (config.datesOverride || {})[dateKey]
  let rawList = null

  if (override) {
    if (override.closed) {
      return { dateKey, dayNumber, windows: [], override, closed: true }
    }
    if (Array.isArray(override.windows)) {
      rawList = override.windows
    }
  }

  if (!rawList) {
    rawList = (config.windows || []).filter(win => {
      if (!Array.isArray(win.days) || win.days.length === 0) return true
      return win.days.indexOf(dayNumber) !== -1
    })
  }

  const windows = rawList.map(normalizeWindow).filter(Boolean)
  return { dateKey, dayNumber, windows, override, closed: false }
}

// 核心判定：给定服务端当前时间，计算开放状态
function computeStatus(nowTs, config) {
  const enabled = !(config && config.enabled === false)

  if (!enabled) {
    return {
      isOpen: true,
      enabled: false,
      reason: 'disabled',
      message: '',
      nextOpenTime: null,
      nextCloseTime: null,
      nextOpenTimeStr: '',
      nextOpenDateStr: '',
      todayWindowsText: '',
      todayWindows: []
    }
  }

  const baseShifted = bjDayStartShifted(nowTs)
  let openInterval = null
  let nextOpen = null
  let todayWindows = []
  let todayClosed = false
  let overrideMessage = ''

  // 从“昨天”开始扫描（兼容跨天时段），向后扫描 7 天，足够覆盖任意周配置
  for (let k = -1; k <= 7; k++) {
    const shiftedDayStart = baseShifted + k * DAY_MS
    const info = windowsOfDay(config, shiftedDayStart)

    if (k === 0) {
      todayWindows = info.windows.map(win => ({ start: win.start, end: win.end }))
      todayClosed = !!info.closed
    }
    if (info.override && info.override.message) {
      overrideMessage = info.override.message
    }

    for (const win of info.windows) {
      const startTs = shiftedDayStart + win.startMin * 60000 - BJ_OFFSET
      let endTs = shiftedDayStart + win.endMin * 60000 - BJ_OFFSET
      if (win.crossDay) endTs += DAY_MS

      if (!openInterval && nowTs >= startTs && nowTs < endTs) {
        openInterval = { startTs, endTs }
      }
      if (startTs > nowTs && (!nextOpen || startTs < nextOpen.startTs)) {
        nextOpen = { startTs, endTs }
      }
    }
  }

  const isOpen = !!openInterval
  const nowDate = formatBJ(nowTs).slice(0, 10)

  let reason = 'open'
  if (!isOpen) {
    if (todayClosed) {
      reason = 'holiday_closed'
    } else if (nextOpen && formatBJ(nextOpen.startTs).slice(0, 10) === nowDate) {
      reason = 'before_open'
    } else {
      reason = 'after_close'
    }
  }

  let message = ''
  if (!isOpen) {
    if (overrideMessage) {
      message = overrideMessage
    } else if (config.message) {
      message = config.message
    } else {
      message = '我们打造了一个纯绿色同校交友平台，这绝不是又一个校园论坛，而是1对1在线聊天室，正在攻克第一所院校--山东医药技师学院！'
    }
  }

  const groupText = (typeof config.groupText === 'string' && config.groupText.trim())
    ? config.groupText : DEFAULT_GROUP_TEXT
  const groupTip = (typeof config.groupTip === 'string' && config.groupTip.trim())
    ? config.groupTip : DEFAULT_GROUP_TIP
  const showQr = config.showQr !== false
  const universities = normalizeUniversities(config.universities)

  return {
    isOpen,
    enabled: true,
    reason,
    message,
    groupText,
    groupTip,
    showQr,
    universities,
    nextOpenTime: nextOpen ? nextOpen.startTs : null,
    nextCloseTime: openInterval ? openInterval.endTs : null,
    nextOpenTimeStr: nextOpen ? formatBJ(nextOpen.startTs).slice(11, 16) : '',
    nextOpenDateStr: nextOpen ? formatBJ(nextOpen.startTs).slice(0, 10) : '',
    todayWindowsText: todayWindows.map(win => `${win.start} - ${win.end}`).join('、'),
    todayWindows
  }
}

async function loadConfig() {
  try {
    const res = await db.collection(CONFIG_COLLECTION).doc(CONFIG_DOC_ID).get()
    if (res && res.data) {
      return res.data
    }
    return DEFAULT_CONFIG
  } catch (e) {
    // 集合或文档不存在：写入一份默认配置，方便后续直接在云开发控制台修改
    try {
      await ensureCollection()
      await db.collection(CONFIG_COLLECTION).add({
        data: Object.assign({}, DEFAULT_CONFIG, {
          _id: CONFIG_DOC_ID,
          remark: '每晚 21:00-23:00 开放。days: 1=周一 ... 7=周日；enabled=false 表示不限制；datesOverride 可做节假日特殊安排',
          createTime: db.serverDate(),
          updateTime: db.serverDate()
        })
      })
      console.log('[getAppStatus] 已写入默认开放配置')
    } catch (err) {
      console.warn('[getAppStatus] 写入默认配置失败（可忽略，将使用内置默认值）:', err)
    }
    return DEFAULT_CONFIG
  }
}

// 服务端把二维码 fileID 转成临时 URL 后统一下发。
// 转换在小范围内缓存，避免每次请求都调用 getTempFileURL；URL 过期前刷新。
let _qrUrlCache = { fileId: '', url: '', expireAt: 0 }
const QR_URL_TTL = 45 * 60 * 1000 // 临时 URL 通常 2 小时有效，45 分钟刷新留余量

async function resolveQrUrl(fileId) {
  if (!fileId) return ''
  const now = Date.now()
  if (_qrUrlCache.fileId === fileId && _qrUrlCache.url && now < _qrUrlCache.expireAt) {
    return _qrUrlCache.url
  }
  try {
    // 防止二维码转换卡住整个云函数（closed 页首屏强依赖此返回值）
    const res = await Promise.race([
      cloud.getTempFileURL({ fileList: [fileId] }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('getTempFileURL timeout')), 3000))
    ])
    const item = res && res.fileList && res.fileList[0]
    const url = item && item.tempFileURL
    if (url) {
      _qrUrlCache = { fileId, url, expireAt: now + QR_URL_TTL }
      return url
    }
    console.warn('[getAppStatus] 二维码 getTempFileURL 未返回 URL:', fileId, res)
  } catch (e) {
    console.error('[getAppStatus] 二维码 getTempFileURL 失败:', fileId, e)
  }
  return ''
}

// 审核/体验环境放行：提审默认使用 develop，trial 为体验版；release 用户不受影响
const REVIEW_ENVS = ['develop', 'trial']

function reviewOpenResult(nowTs) {
  return {
    code: 0,
    isOpen: true,
    enabled: true,
    reason: 'review_env',
    message: '',
    groupText: DEFAULT_GROUP_TEXT,
    groupTip: DEFAULT_GROUP_TIP,
    showQr: true,
    nextOpenTime: null,
    nextCloseTime: null,
    nextOpenTimeStr: '',
    nextOpenDateStr: '',
    todayWindowsText: '',
    todayWindows: [],
    reviewEnv: true,
    serverTime: nowTs,
    serverTimeStr: formatBJ(nowTs),
    cached: false,
    qrUrl: '',
    qrConfigured: false
  }
}

exports.main = async (event = {}) => {
  const now = Date.now()
  const envVersion = event.envVersion || ''

  // 必须放在短缓存判断之前：审核环境永远实时放行，避免被正式版缓存结果污染
  if (REVIEW_ENVS.indexOf(envVersion) !== -1) {
    return reviewOpenResult(now)
  }

  // 非强制刷新时走短缓存
  if (!event.force && _cache.data && now - _cache.at < CACHE_TTL) {
    return Object.assign({}, _cache.data, {
      serverTime: now,
      serverTimeStr: formatBJ(now),
      cached: true
    })
  }

  const config = await loadConfig()
  const status = computeStatus(now, config)

  const qrFileId = typeof config.qrFileId === 'string' ? config.qrFileId.trim() : ''
  const qrUrl = status.isOpen ? '' : await resolveQrUrl(qrFileId)

  const result = Object.assign({
    code: 0,
    serverTime: now,
    serverTimeStr: formatBJ(now),
    cached: false,
    qrUrl,
    qrConfigured: !!qrFileId
  }, status)

  _cache = { at: now, data: result }
  return result
}
