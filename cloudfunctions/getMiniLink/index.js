// 云函数入口：生成小程序跳转链接（Short Link / URL Link / URL Scheme）
//
// 为什么不用 cloud.openapi（云调用）：
//   云调用要求「必须由小程序端触发的云函数」发起，微信才会注入 openapi access_token。
//   定时触发器 / 服务端直调都会返回 -501001 INVALID_WX_ACCESS_TOKEN。
//   因此这里走标准 HTTPS 服务端接口，用 access_token 鉴权，与云调用权限无关。
//
// 所需环境变量（云函数配置 -> 环境变量）：
//   WX_APPID      小程序 AppID
//   WX_APP_SECRET 小程序 AppSecret
//
// 调用方式（小程序端）：
//   wx.cloud.callFunction({ name: 'getMiniLink' })
// 返回 { code, shortlink, urllink, urllinkPermanent, urlscheme, path }
const cloud = require('wx-server-sdk')
const https = require('https')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const API_HOST = 'api.weixin.qq.com'
const DB_COLLECTION = 'app_config'
const DB_DOC_ID = 'minilink_result'
const DEFAULT_PATH = 'pages/chat-list/chat-list'
const PAGE_TITLE = '你的回声谷'

// access_token 缓存（7200 秒有效，提前 5 分钟刷新）
let _tokenCache = { token: '', at: 0 }
const TOKEN_TTL = 7000 * 1000

function request(apiPath, { query, body } = {}) {
  return new Promise((resolve, reject) => {
    // 必须显式带 Content-Length：用 chunked 传输时微信服务器会直接断开连接，表现为空响应
    const payload = body ? Buffer.from(JSON.stringify(body), 'utf8') : null
    const headers = {}
    if (payload) {
      headers['Content-Type'] = 'application/json'
      headers['Content-Length'] = payload.length
    }
    const options = {
      hostname: API_HOST,
      path: apiPath + (query || ''),
      method: payload ? 'POST' : 'GET',
      headers
    }
    const req = https.request(options, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8')
        try {
          resolve(JSON.parse(raw))
        } catch (e) {
          resolve({ errcode: -1, errmsg: 'parse error (len=' + raw.length + ')' })
        }
      })
    })
    req.on('error', reject)
    if (payload) req.write(payload)
    req.end()
  })
}

async function getAccessToken() {
  const now = Date.now()
  if (_tokenCache.token && now - _tokenCache.at < TOKEN_TTL) {
    return _tokenCache.token
  }
  const appid = process.env.WX_APPID
  const secret = process.env.WX_APP_SECRET
  if (!appid || !secret) {
    throw new Error('缺少环境变量 WX_APPID / WX_APP_SECRET')
  }
  const res = await request(
    '/cgi-bin/token?grant_type=client_credential&appid=' +
      encodeURIComponent(appid) + '&secret=' + encodeURIComponent(secret)
  )
  if (!res.access_token) {
    throw new Error('获取 access_token 失败: ' + JSON.stringify(res))
  }
  _tokenCache = { token: res.access_token, at: now }
  return res.access_token
}

async function call(apiPath, body) {
  const token = await getAccessToken()
  return request(apiPath + '?access_token=' + encodeURIComponent(token), { body })
}

exports.main = async (event = {}) => {
  const path = (event && event.path) || DEFAULT_PATH
  const query = (event && event.query) || ''

  try {
    const shortRes = await call('/wxa/genwxashortlink', {
      page_url: path + (query ? '?' + query : ''),
      page_title: PAGE_TITLE,
      is_permanent: true
    })

    const urlRes = await call('/wxa/generate_urllink', {
      path: path,
      query: query,
      expire_type: 1,
      expire_interval: 30,
      env_version: 'release'
    })

    const urlPermanentRes = await call('/wxa/generate_urllink', {
      path: path,
      query: query,
      expire_type: 0,
      env_version: 'release'
    })

    const schemeRes = await call('/wxa/generatescheme', {
      jump_wxa: { path: path, query: query, env_version: 'release' },
      expire_type: 1,
      expire_interval: 30
    })

    const payload = {
      code: 0,
      path: path,
      query: query,
      shortlink: shortRes.errcode === 0 ? shortRes.link : '',
      urllink: urlRes.errcode === 0 ? urlRes.url_link : '',
      urllinkPermanent: urlPermanentRes.errcode === 0 ? urlPermanentRes.url_link : '',
      urlscheme: schemeRes.errcode === 0 ? schemeRes.openlink : '',
      errors: {
        shortlink: shortRes.errcode === 0 ? null : shortRes,
        urllink: urlRes.errcode === 0 ? null : urlRes,
        urllinkPermanent: urlPermanentRes.errcode === 0 ? null : urlPermanentRes,
        urlscheme: schemeRes.errcode === 0 ? null : schemeRes
      },
      updateTime: new Date().toISOString()
    }

    // 落库，供小程序端直接读取用于分享
    try {
      await cloud.database().collection(DB_COLLECTION).doc(DB_DOC_ID).set({ data: payload })
    } catch (e) {
      console.warn('[getMiniLink] 落库失败（不影响返回）:', e && e.errMsg ? e.errMsg : e)
    }

    return payload
  } catch (e) {
    console.error('[getMiniLink] 生成失败:', e)
    return { code: -1, message: (e && e.message) || String(e) }
  }
}
