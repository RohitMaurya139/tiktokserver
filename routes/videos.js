const express = require('express');
const multer = require('multer');
const Video = require('../models/Video');
const PostHistory = require('../models/PostHistory');
const cloudinaryService = require('../services/cloudinary');
const router = express.Router();

// Multer: memory storage, 500MB limit
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['video/mp4', 'video/webm'];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new Error(`Invalid file type: ${file.mimetype}. Use MP4 or WebM.`));
  },
});

// POST /api/videos — upload video to Cloudinary + save metadata to MongoDB
router.post('/', upload.single('video'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No video file provided' });
    }

    const { caption, scheduledTime, videoName, mimeType, hashtags, description } = req.body;

    if (!scheduledTime) {
      return res.status(400).json({ error: 'scheduledTime is required' });
    }

    // Upload to Cloudinary
    console.log(`[API] Uploading ${req.file.originalname} (${(req.file.size / 1024 / 1024).toFixed(1)}MB) to Cloudinary...`);

    const cloudResult = await cloudinaryService.uploadVideo(req.file.buffer, {
      public_id: `post_${Date.now()}`,
    });

    console.log(`[API] Cloudinary upload complete: ${cloudResult.public_id}`);

    // Parse hashtags from caption or explicit field
    let parsedHashtags = [];
    if (hashtags) {
      parsedHashtags = typeof hashtags === 'string' ? JSON.parse(hashtags) : hashtags;
    }
    // Also extract #hashtags from caption
    const captionTags = (caption || '').match(/#\w+/g) || [];
    parsedHashtags = [...new Set([...parsedHashtags, ...captionTags])];

    // Save to MongoDB
    const video = await Video.create({
      cloudinaryId: cloudResult.public_id,
      cloudinaryUrl: cloudResult.secure_url,
      videoName: videoName || req.file.originalname,
      mimeType: mimeType || req.file.mimetype,
      fileSize: req.file.size,
      caption: caption || '',
      hashtags: parsedHashtags,
      description: description || '',
      scheduledTime: Number(scheduledTime),
      status: 'pending',
    });

    // Log to history
    await PostHistory.create({
      videoId: video._id,
      action: 'scheduled',
      details: `Scheduled for ${new Date(Number(scheduledTime)).toISOString()}`,
    });

    console.log(`[API] Video saved: ${video._id}`);
    res.status(201).json(video);
  } catch (err) {
    next(err);
  }
});

// GET /api/videos — list videos (optional ?status=pending filter)
router.get('/', async (req, res, next) => {
  try {
    const { status, limit = 50, offset = 0 } = req.query;
    const filter = {};
    if (status) filter.status = status;

    const videos = await Video.find(filter)
      .select('-__v')
      .sort({ scheduledTime: 1 })
      .skip(Number(offset))
      .limit(Number(limit));

    res.json(videos);
  } catch (err) {
    next(err);
  }
});

// GET /api/videos/pending — get videos ready to post (scheduledTime <= now)
router.get('/pending', async (req, res, next) => {
  try {
    const videos = await Video.find({
      status: 'pending',
      scheduledTime: { $lte: Date.now() },
    }).sort({ scheduledTime: 1 });

    res.json(videos);
  } catch (err) {
    next(err);
  }
});

// GET /api/videos/stats — aggregate stats for analytics
router.get('/stats', async (req, res, next) => {
  try {
    const [stats] = await Video.aggregate([
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                published: { $sum: { $cond: [{ $eq: ['$status', 'published'] }, 1, 0] } },
                failed: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
                pending: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
                processing: { $sum: { $cond: [{ $eq: ['$status', 'processing'] }, 1, 0] } },
              },
            },
          ],
          failReasons: [
            { $match: { status: 'failed', failReason: { $exists: true } } },
            { $group: { _id: '$failReason', count: { $sum: 1 } } },
          ],
          avgUpload: [
            { $match: { status: 'published' } },
            {
              $group: {
                _id: null,
                avg: { $avg: { $subtract: ['$updatedAt', '$createdAt'] } },
              },
            },
          ],
        },
      },
    ]);

    const totals = stats.totals[0] || { total: 0, published: 0, failed: 0, pending: 0, processing: 0 };
    const failReasons = {};
    for (const r of stats.failReasons) {
      failReasons[r._id] = r.count;
    }

    res.json({
      total: totals.total,
      published: totals.published,
      failed: totals.failed,
      pending: totals.pending,
      processing: totals.processing,
      successRate: totals.total > 0 ? Math.round((totals.published / totals.total) * 100) : 0,
      failReasons,
      avgUploadTime: stats.avgUpload[0]?.avg ? Math.round(stats.avgUpload[0].avg) : 0,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/videos/:id — get single video
router.get('/:id', async (req, res, next) => {
  try {
    const video = await Video.findById(req.params.id).select('-__v');
    if (!video) return res.status(404).json({ error: 'Video not found' });
    res.json(video);
  } catch (err) {
    next(err);
  }
});

// PATCH /api/videos/:id — update video fields
router.patch('/:id', async (req, res, next) => {
  try {
    const allowed = ['status', 'caption', 'hashtags', 'description', 'scheduledTime', 'retryCount', 'failReason', 'failLogs'];
    const updates = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    }

    const video = await Video.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    if (!video) return res.status(404).json({ error: 'Video not found' });

    // Log status changes to history
    if (updates.status) {
      await PostHistory.create({
        videoId: video._id,
        action: updates.status,
        details: updates.failReason || undefined,
      });
    }

    res.json(video);
  } catch (err) {
    next(err);
  }
});

// POST /api/videos/:id/fail — mark video as failed with reason + retry logic
router.post('/:id/fail', async (req, res, next) => {
  try {
    const { reason } = req.body;
    const video = await Video.findById(req.params.id);
    if (!video) return res.status(404).json({ error: 'Video not found' });

    video.status = 'failed';
    video.failReason = reason || 'unknown';
    video.failLogs.push({
      reason: reason || 'unknown',
      timestamp: Date.now(),
      retryAttempt: video.retryCount,
    });
    await video.save();

    await PostHistory.create({
      videoId: video._id,
      action: 'failed',
      errorLog: reason,
    });

    res.json(video);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/videos/:id — delete from MongoDB + Cloudinary
router.delete('/:id', async (req, res, next) => {
  try {
    const video = await Video.findById(req.params.id);
    if (!video) return res.status(404).json({ error: 'Video not found' });

    // Delete from Cloudinary
    if (video.cloudinaryId) {
      try {
        await cloudinaryService.deleteVideo(video.cloudinaryId);
      } catch (err) {
        console.warn('[API] Cloudinary delete failed (continuing):', err.message);
      }
    }

    await Video.findByIdAndDelete(req.params.id);

    await PostHistory.create({
      videoId: video._id,
      action: 'cancelled',
      details: 'Deleted by user',
    });

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
