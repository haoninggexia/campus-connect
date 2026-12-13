//app.js
App({
    globalData: {
        userInfo: {},
        cloudEnv: 'cloud1-d3gh3da2m2b1bafeb', // ⚠️ 请替换为你的云开发环境ID
        db: null,
        cloud: null,
        unreadTotal: 0,
        unreadListeners: [],
        // 小程序运行环境：develop=开发版（提审默认）、trial=体验版、release=正式版
        envVersion: (function () {
            try {
                const info = wx.getAccountInfoSync()
                return (info.miniProgram && info.miniProgram.envVersion) || 'release'
            } catch (e) {
                return 'release'
            }
        })(),
        tabBar: {
            list: [
                { pagePath: 'pages/chat-list/chat-list', text: '首页' },
                { pagePath: 'pages/messages/messages', text: '消息' },
                { pagePath: 'pages/my-profile/my-profile', text: '我的' }
            ]
        }
    },

    // 离线聊天室不再强制授权登录：首次启动自动创建本地匿名身份
    ensureLocalUser() {
        let userInfo = wx.getStorageSync('user_info') || {}
        if (!userInfo.userID) {
            const suffix = Math.random().toString(36).slice(2, 8)
            userInfo = {
                userID: `anon_${Date.now()}_${suffix}`,
                nickName: `匿名用户${suffix.slice(0, 4)}`,
                avatarUrl: '/image/other_head.jpg',
                gender: '',
                university: ''
            }
            wx.setStorageSync('user_info', userInfo)
        }
        this.globalData.userInfo = userInfo
        return userInfo
    },

    ensureRegisteredUser() {
        if (!wx.cloud) return
        const userInfo = this.ensureLocalUser()
        // 未在学校页完成注册前，不把用户放入匹配池
        if (!userInfo.university) return
        wx.cloud.callFunction({
            name: 'matchRoom',
            data: { action: 'register', userInfo }
        }).catch(e => {
            console.warn('注册用户失败:', e)
        })
    },

    setUnreadTotal(total) {
        const value = Math.max(0, Number(total) || 0)
        this.globalData.unreadTotal = value
        try {
            wx.setStorageSync('unread_total', value)
        } catch (e) {
            console.warn('缓存未读总数失败:', e)
        }
        this.globalData.unreadListeners.forEach(fn => {
            try {
                fn(value)
            } catch (e) {
                console.warn('通知未读数监听失败:', e)
            }
        })
    },

    onUnreadChange(listener) {
        this.globalData.unreadListeners.push(listener)
        listener(this.globalData.unreadTotal)
        return () => {
            const index = this.globalData.unreadListeners.indexOf(listener)
            if (index !== -1) this.globalData.unreadListeners.splice(index, 1)
        }
    },

    async refreshUnreadTotal() {
        if (!wx.cloud) return
        try {
            const res = await wx.cloud.callFunction({ name: 'getUnreadTotal', data: {} })
            const result = res.result || {}
            if (result.code === 0) {
                this.setUnreadTotal(result.total || 0)
            }
        } catch (e) {
            console.warn('刷新未读总数失败:', e)
        }
    },

    startUnreadPolling() {
        if (this._unreadTimer) return
        this.refreshUnreadTotal()
        this._unreadTimer = setInterval(() => this.refreshUnreadTotal(), 15000)
    },

    stopUnreadPolling() {
        if (this._unreadTimer) {
            clearInterval(this._unreadTimer)
            this._unreadTimer = null
        }
    },

    getIMHandler() {
        if (!this.appIMDelegate) {
            const AppIMDelegate = require("./delegate/app-im-delegate").default;
            this.appIMDelegate = new AppIMDelegate(this);
            this.appIMDelegate.onLaunch({});
        }
        return this.appIMDelegate.getIMHandlerDelegate();
    },

    // 朋友圈卡片 / 小程序码入口统一跳到圣诞树页
    // 朋友圈分享只能带 query、不能指定 path；小程序码的树号在 query.scene（App 层的 options.scene 是场景值数字）
    _routeXmasEntry(options) {
        if (!options) return
        // 朋友圈单页模式（scene=1154）禁止 reLaunch，卡片已经打开分享页，交给页面 onLoad 解析 query
        if (Number(options.scene) === 1154) return
        const q = options.query || options
        let raw = q.treeCode || q.scene || ''
        try { raw = decodeURIComponent(String(raw)) } catch (e) { raw = String(raw) }
        const m = String(raw).match(/(?:^|&)treeCode=([^&]+)/)
        if (m) raw = m[1]
        const code = String(raw).toUpperCase().replace(/[^A-Z0-9]/g, '')
        // 页面参数里的 scene 也可能是系统场景值（1xxx），不是树号
        if (!code || (!q.treeCode && /^\d{1,4}$/.test(code))) return

        const target = '/pages/christmas/index?treeCode=' + code + '&from=share'
        if (this._xmasLastRoute === target && Date.now() - this._xmasLastAt < 5000) return
        this._xmasLastRoute = target
        this._xmasLastAt = Date.now()

        // onLaunch 时页面栈可能还没就绪，延后到下一 tick
        setTimeout(() => {
            const pages = getCurrentPages()
            const cur = pages && pages.length ? pages[pages.length - 1] : null
            if (cur && cur.route === 'pages/christmas/index') {
                // 同路由但树号不同（例如已在自己的树上扫了别人的海报码），必须按新树号重新进入
                const curRaw = (cur.options && (cur.options.treeCode || cur.options.scene)) ||
                    (cur.data && cur.data.tree && cur.data.tree.treeCode) || ''
                const curCode = String(curRaw).toUpperCase().replace(/[^A-Z0-9]/g, '')
                if (curCode === code) return
            }
            wx.reLaunch({
                url: target,
                fail: (e) => console.warn('[xmas] 分享入口跳转失败:', e)
            })
        }, 0)
    },

    // 朋友圈卡片（非圣诞树页）只能带 query，单页模式下无法跳转；
    // 用户点底部「前往小程序」进入真实小程序后，统一送到首页。
    _routeTimelineHome(options) {
        if (!options) return
        const q = options.query || options
        if (q.from !== 'timeline') return
        const scene = Number(options.scene !== undefined ? options.scene : q.scene)
        if (scene === 1154) return // 单页模式禁止 reLaunch，交给首页入口预览引导
        const key = String(q.from) + '_' + scene
        const now = Date.now()
        if (this._timelineHomeKey === key && now - this._timelineHomeAt < 5000) return
        this._timelineHomeKey = key
        this._timelineHomeAt = now
        setTimeout(() => {
            const pages = getCurrentPages()
            const cur = pages && pages.length ? pages[pages.length - 1] : null
            if (cur && cur.route === 'pages/chat-list/chat-list') return
            wx.reLaunch({
                url: '/pages/chat-list/chat-list',
                fail: (e) => console.warn('[timeline] 朋友圈卡片进入首页失败:', e)
            })
        }, 0)
    },

    onLaunch(options) {
        this.ensureLocalUser()
        try {
            this.globalData.unreadTotal = Number(wx.getStorageSync('unread_total') || 0)
        } catch (e) {
            this.globalData.unreadTotal = 0
        }

        // 初始化云开发：跨用户匹配与消息持久化仍需要云端存储
        if (!wx.cloud) {
            console.error('请使用 2.2.3 或以上的基础库以使用云能力');
        } else {
            wx.cloud.init({
                env: this.globalData.cloudEnv,
                traceUser: true,
            });
            this.globalData.cloud = wx.cloud;
            this.globalData.db = wx.cloud.database();
            console.log('云开发初始化成功，环境ID:', this.globalData.cloudEnv);
        }

        // 保留 IM 委托，供旧的登录/个人中心页面继续使用；离线聊天主链路不依赖它
        const AppIMDelegate = require("./delegate/app-im-delegate").default;
        this.appIMDelegate = new AppIMDelegate(this);
        this.appIMDelegate.onLaunch(options);

        // 注册当前用户，使其可被其他用户匹配
        this.ensureRegisteredUser();

        // tabBar“消息”总未读角标
        this.startUnreadPolling();

        // 朋友圈卡片 / 小程序码：跳到分享者的树
        this._routeXmasEntry(options);
        // 其他页面朋友圈卡片：进入小程序后跳首页
        this._routeTimelineHome(options);
    },

    onHide() {
        if (this.appIMDelegate) {
            this.appIMDelegate.onHide();
        }
        this.stopUnreadPolling();
    },

    onShow(options) {
        if (this.appIMDelegate) {
            this.appIMDelegate.onShow(options);
        }
        this.ensureRegisteredUser();
        this.startUnreadPolling();
        this._routeXmasEntry(options);
        this._routeTimelineHome(options);
    }
});
