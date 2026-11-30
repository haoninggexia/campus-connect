//app.js
App({
    globalData: {
        userInfo: {},
        cloudEnv: 'cloud1-d3gh3da2m2b1bafeb', // ⚠️ 请替换为你的云开发环境ID
        db: null,
        cloud: null,
        userLocation: null, // 用户位置信息
        // 小程序运行环境：develop=开发版（提审默认）、trial=体验版、release=正式版
        // 审核/体验环境由服务端跳过开放时间限制，正式版用户不受影响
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
                { pagePath: 'pages/my-profile/my-profile', text: '我的' }
            ]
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
        // 初始化云开发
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

        // 首屏就绪后再做非必要初始化，避免冷启动瞬间并发请求拖慢调试通道建立
        setTimeout(() => {
            this.startHeartbeat();
            this.getUserLocation();
        }, 3000);

        // 初始化IM委托（SDK 在首次真正需要时才加载，避免拖慢启动）
        const AppIMDelegate = require("./delegate/app-im-delegate").default;
        this.appIMDelegate = new AppIMDelegate(this);
        this.appIMDelegate.onLaunch(options);
    },

    // 获取用户位置（模糊定位，精度为公里级，无需授权弹窗）
    getUserLocation() {
        wx.getFuzzyLocation({
            type: 'gcj02',
            success: (res) => {
                const location = {
                    latitude: res.latitude,
                    longitude: res.longitude
                };
                this.globalData.userLocation = location;
                console.log('获取模糊位置成功:', location);
            },
            fail: (err) => {
                console.log('获取模糊位置失败（请确认已申请 getFuzzyLocation 接口权限）:', err);
            }
        });
    },
    onHide() {
        this.appIMDelegate.onHide();
        this.stopHeartbeat();
    },
    onShow(options) {
        this.appIMDelegate.onShow(options);
        // 回到前台时恢复在线心跳（延迟，避免与首屏加载抢占资源）
        setTimeout(() => this.startHeartbeat(), 1000);
    },

    // 在线状态心跳：定期上报用户在线
    startHeartbeat() {
        if (this._heartbeatTimer) return;

        const sendHeartbeat = () => {
            const userInfo = wx.getStorageSync('user_info') || {};
            wx.cloud.callFunction({
                name: 'updateOnlineStatus',
                data: {
                    userID: userInfo.userID || '',
                    nickName: userInfo.nickName || '',
                    avatarUrl: userInfo.avatarUrl || ''
                }
            }).catch(err => {
                console.warn('在线心跳上报失败:', err);
            });
        };

        sendHeartbeat();
        this._heartbeatTimer = setInterval(sendHeartbeat, 50000); // 每50秒上报一次（在线判定阈值为60秒，留10秒余量）
    },

    // 停止在线状态心跳
    stopHeartbeat() {
        if (this._heartbeatTimer) {
            clearInterval(this._heartbeatTimer);
            this._heartbeatTimer = null;
        }
    }
});