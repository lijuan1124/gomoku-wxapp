// app.js
App({
  globalData: { openid: null, nickName: '' },

  onLaunch() {
    this.nickName = wx.getStorageSync('gomoku_nickname');
    if (!this.nickName) {
      this.nickName = '棋友' + String(Math.floor(Math.random() * 9000 + 1000));
      wx.setStorageSync('gomoku_nickname', this.nickName);
    }
    this.globalData.nickName = this.nickName;
    if (wx.cloud) {
      wx.cloud.init({ traceUser: true });
      this.getOpenid();
    }
  },

  getOpenid() {
    wx.cloud.callFunction({
      name: 'login',
      success: res => {
        if (res.result && res.result.openid) this.globalData.openid = res.result.openid;
      }
    });
  }
});
