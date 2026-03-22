const express = require('express');
const PostHistory = require('../models/PostHistory');
const router = express.Router();

// GET /api/history — list post history (newest first)
router.get('/', async (req, res, next) => {
  try {
    const { videoId, limit = 100, offset = 0 } = req.query;
    const filter = {};
    if (videoId) filter.videoId = videoId;

    const history = await PostHistory.find(filter)
      .sort({ timestamp: -1 })
      .skip(Number(offset))
      .limit(Number(limit))
      .populate('videoId', 'videoName caption status');

    res.json(history);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
