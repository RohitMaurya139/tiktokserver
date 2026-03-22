const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  tiktokUsername: { type: String },
  apiTokens: {
    accessToken: String,
    refreshToken: String,
    expiresAt: Date,
  },
  settings: {
    maxRetries: { type: Number, default: 3 },
    retryIntervalMinutes: { type: Number, default: 10 },
    defaultHashtags: [String],
  },
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);
