Component({
  data: {
    selected: 0,
    unreadTotal: 0,
    unreadBadgeText: '',
    list: [
      { pagePath: 'pages/chat-list/chat-list', text: '首页' },
      { pagePath: 'pages/messages/messages', text: '消息' },
      { pagePath: 'pages/my-profile/my-profile', text: '我的' }
    ]
  },

  lifetimes: {
    attached() {
      const app = getApp()
      if (!app || !app.onUnreadChange) return

      this._offUnreadChange = app.onUnreadChange((total) => {
        const value = Math.max(0, Number(total) || 0)
        this.setData({
          unreadTotal: value,
          unreadBadgeText: value > 99 ? '99+' : String(value)
        })
      })
    },

    detached() {
      if (this._offUnreadChange) {
        this._offUnreadChange()
        this._offUnreadChange = null
      }
    }
  },

  methods: {
    switchTab(e) {
      const { path, index } = e.currentTarget.dataset;
      if (this.data.selected === index) return;

      wx.switchTab({
        url: `/${path}`
      });
    }
  }
});
