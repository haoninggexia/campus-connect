const timelineShare = require('../../utils/timeline-share')

Page({
  data: {},

  onShareAppMessage: timelineShare.onShareAppMessage,
  onShareTimeline: timelineShare.onShareTimeline,

  onLoad(options) {
    timelineShare.prepare(this, options)
  }
})
