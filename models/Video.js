const mongoose = require('mongoose');

const videoSchema = new mongoose.Schema({
  cloudinaryId: { type: String, required: true },
  cloudinaryUrl: { type: String, required: true },
  videoName: { type: String, required: true },
  mimeType: { type: String, default: 'video/mp4' },
  fileSize: { type: Number, default: 0 },
  caption: { type: String, default: '' },
  hashtags: [{ type: String }],
  description: { type: String, default: '' },
  scheduledTime: { type: Number, required: true },
  status: {
    type: String,
    enum: ['pending', 'processing', 'published', 'failed'],
    default: 'pending',
  },
  retryCount: { type: Number, default: 0 },
  failReason: { type: String },
  failLogs: [{
    reason: String,
    timestamp: { type: Number, default: Date.now },
    retryAttempt: Number,
  }],
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

videoSchema.index({ status: 1, scheduledTime: 1 });
videoSchema.index({ scheduledTime: 1 });

module.exports = mongoose.model('Video', videoSchema);
