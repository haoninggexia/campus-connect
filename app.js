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
    }
});
