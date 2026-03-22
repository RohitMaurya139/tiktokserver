const mongoose = require('mongoose');

const postHistorySchema = new mongoose.Schema({
  videoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Video', required: true },
  action: {
    type: String,
    enum: ['scheduled', 'processing', 'published', 'failed', 'retried', 'cancelled'],
    required: true,
  },
  details: { type: String },
  errorLog: { type: String },
  timestamp: { type: Number, default: Date.now },
}, { timestamps: false });

postHistorySchema.index({ videoId: 1 });
postHistorySchema.index({ timestamp: -1 });

module.exports = mongoose.model('PostHistory', postHistorySchema);
