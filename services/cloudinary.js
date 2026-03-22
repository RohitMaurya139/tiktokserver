const cloudinary = require('../config/cloudinary');
const { Readable } = require('stream');

/**
 * Upload a video buffer to Cloudinary via stream (memory-efficient for large files).
 * Returns { public_id, secure_url, bytes, duration, format, ... }
 */
function uploadVideo(buffer, options = {}) {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        resource_type: 'video',
        folder: 'tiktok-posts',
        ...options,
      },
      (error, result) => {
        if (error) return reject(error);
        resolve(result);
      }
    );

    const readable = Readable.from(buffer);
    readable.pipe(uploadStream);
  });
}

/**
 * Get a secure download URL for a video.
 * Uses Cloudinary's URL generation (no expiry by default).
 */
function getSecureUrl(publicId) {
  return cloudinary.url(publicId, {
    resource_type: 'video',
    secure: true,
  });
}

/**
 * Delete a video from Cloudinary by public_id.
 */
async function deleteVideo(publicId) {
  return cloudinary.uploader.destroy(publicId, { resource_type: 'video' });
}

/**
 * Get video metadata from Cloudinary.
 */
async function getVideoInfo(publicId) {
  return cloudinary.api.resource(publicId, { resource_type: 'video' });
}

module.exports = { uploadVideo, getSecureUrl, deleteVideo, getVideoInfo };
