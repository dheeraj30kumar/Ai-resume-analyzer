import mongoose from 'mongoose';
import { isDbConnected } from '../config/db.js';
import { InterviewSession } from '../models/InterviewSession.js';

export const INTERVIEW_RECORDING_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_INTERVIEW_RECORDING_BYTES = 150 * 1024 * 1024;
const GRIDFS_BUCKET_NAME = 'interviewRecordings';

export function getRecordingExpiryDate(uploadedAt) {
  return new Date(uploadedAt.getTime() + INTERVIEW_RECORDING_RETENTION_MS);
}

export function getPublicRecordingMetadata(recording, now = new Date()) {
  const expiresAt = recording?.expiresAt ? new Date(recording.expiresAt) : null;
  return {
    available: Boolean(recording?.fileId && expiresAt && expiresAt > now),
    uploadedAt: recording?.uploadedAt || null,
    expiresAt: recording?.expiresAt || null,
  };
}

export function getInterviewRecordingBucket() {
  if (!isDbConnected()) {
    const error = new Error('MongoDB is currently disconnected.');
    error.statusCode = 503;
    throw error;
  }
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
    bucketName: GRIDFS_BUCKET_NAME,
  });
}

export async function deleteInterviewRecording(fileId) {
  if (!fileId) return;
  const bucket = getInterviewRecordingBucket();
  const existingFile = await bucket.find({ _id: fileId }).limit(1).hasNext();
  if (existingFile) await bucket.delete(fileId);
}

export async function cleanupExpiredInterviewRecordings(now = new Date()) {
  if (!isDbConnected()) return 0;

  const bucket = getInterviewRecordingBucket();
  const expiredFiles = await bucket
    .find({ 'metadata.expiresAt': { $lte: now } })
    .toArray();

  for (const file of expiredFiles) {
    await bucket.delete(file._id);
    await InterviewSession.updateOne(
      { 'recording.fileId': file._id },
      {
        $unset: {
          'recording.fileId': '',
          'recording.contentType': '',
          'recording.size': '',
          'recording.uploadedAt': '',
          'recording.expiresAt': '',
        },
      }
    );
  }

  return expiredFiles.length;
}
