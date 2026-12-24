import { createReadStream, createWriteStream } from 'node:fs';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import mongoose from 'mongoose';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { isDbConnected } from '../config/db.js';
import { InterviewSession } from '../models/InterviewSession.js';

export const INTERVIEW_RECORDING_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_INTERVIEW_RECORDING_BYTES = 20 * 1024 * 1024;
export const MAX_INTERVIEW_RECORDING_UPLOAD_BYTES = 50 * 1024 * 1024;
const GRIDFS_BUCKET_NAME = 'interviewRecordings';
const pendingCompressionTasks = new Map();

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

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.FFMPEG_PATH || 'ffmpeg', args, {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
      stderr = `${stderr}${chunk}`.slice(-4000);
    });
    child.once('error', (cause) => {
      const error = new Error(
        'FFmpeg is required to compress interview videos. Install FFmpeg or set FFMPEG_PATH.'
      );
      error.statusCode = 503;
      error.cause = cause;
      reject(error);
    });
    child.once('close', (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      const error = new Error('Could not compress the interview recording.');
      error.statusCode = 500;
      error.details = stderr;
      reject(error);
    });
  });
}

async function encodeInterviewRecording(inputPath, outputPath) {
  let videoBitrate = 120;
  let audioBitrate = 24;
  let outputSize = 0;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    await runFfmpeg([
      '-nostdin',
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      inputPath,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-vf',
      'scale=320:240:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=320:240:(ow-iw)/2:(oh-ih)/2,fps=15',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-b:v',
      `${videoBitrate}k`,
      '-maxrate',
      `${videoBitrate}k`,
      '-bufsize',
      `${videoBitrate * 2}k`,
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      `${audioBitrate}k`,
      '-ac',
      '1',
      '-ar',
      '24000',
      '-map_metadata',
      '-1',
      '-movflags',
      '+faststart',
      outputPath,
    ]);

    outputSize = (await stat(outputPath)).size;
    if (outputSize <= MAX_INTERVIEW_RECORDING_BYTES) return outputSize;

    const scale = (MAX_INTERVIEW_RECORDING_BYTES * 0.9) / outputSize;
    videoBitrate = Math.max(32, Math.floor(videoBitrate * scale));
    audioBitrate = Math.max(12, Math.floor(audioBitrate * scale));
  }

  const error = new Error('The compressed interview recording still exceeds the 20 MB limit.');
  error.statusCode = 413;
  throw error;
}

export async function compressInterviewRecordingStream(sourceStream) {
  const directory = await mkdtemp(join(tmpdir(), 'resumeiq-interview-'));
  const inputPath = join(directory, 'source-recording');
  const outputPath = join(directory, 'compressed-recording.mp4');

  try {
    await pipeline(sourceStream, createWriteStream(inputPath));
    const size = await encodeInterviewRecording(inputPath, outputPath);
    return {
      path: outputPath,
      size,
      cleanup: () => rm(directory, { recursive: true, force: true }),
    };
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}

async function compressStoredRecording(session, bucket, sourceFile) {
  const recording = session.recording;
  const compressed = await compressInterviewRecordingStream(
    bucket.openDownloadStream(sourceFile._id)
  );
  let compressedFileId = null;

  try {
    const upload = bucket.openUploadStream(`interview-${session._id}.mp4`, {
      contentType: 'video/mp4',
      metadata: {
        sessionId: String(session._id),
        userId: String(session.userId),
        contentType: 'video/mp4',
        expiresAt: recording.expiresAt,
      },
    });
    compressedFileId = upload.id;
    await pipeline(createReadStream(compressed.path), upload);

    const update = await InterviewSession.updateOne(
      {
        _id: session._id,
        userId: session.userId,
        'recording.fileId': sourceFile._id,
      },
      {
        $set: {
          'recording.fileId': compressedFileId,
          'recording.contentType': 'video/mp4',
          'recording.size': compressed.size,
        },
      }
    );

    if (update.modifiedCount !== 1) {
      await deleteInterviewRecording(compressedFileId);
      compressedFileId = null;
      const latest = await InterviewSession.findById(session._id)
        .select('recording')
        .lean();
      if (!latest?.recording?.fileId) {
        const error = new Error('Interview recording is no longer available.');
        error.statusCode = 404;
        throw error;
      }
      return latest.recording;
    }

    compressedFileId = null;
    try {
      await deleteInterviewRecording(sourceFile._id);
    } catch (error) {
      console.error('[Interview recording] Failed to remove the replaced original:', error);
    }
    return {
      ...recording,
      fileId: upload.id,
      contentType: 'video/mp4',
      size: compressed.size,
    };
  } catch (error) {
    if (compressedFileId) {
      try {
        await deleteInterviewRecording(compressedFileId);
      } catch (cleanupError) {
        console.error('[Interview recording] Failed to remove an unlinked compressed upload:', cleanupError);
      }
    }
    throw error;
  } finally {
    await compressed.cleanup();
  }
}

async function compressStoredRecordingIfNeeded(session, bucket) {
  const recording = session.recording;
  const sourceFile = await bucket.find({ _id: recording.fileId }).limit(1).next();
  if (
    !sourceFile ||
    sourceFile.metadata?.sessionId !== String(session._id) ||
    sourceFile.metadata?.userId !== String(session.userId)
  ) {
    const error = new Error('No interview recording is available.');
    error.statusCode = 404;
    throw error;
  }
  if (Number(sourceFile.length) <= MAX_INTERVIEW_RECORDING_BYTES) {
    return recording;
  }
  return compressStoredRecording(session, bucket, sourceFile);
}

export async function ensureInterviewRecordingSize(session, bucket) {
  const sessionId = String(session._id);
  const pending = pendingCompressionTasks.get(sessionId);
  if (pending) return pending;

  const task = compressStoredRecordingIfNeeded(session, bucket);
  pendingCompressionTasks.set(sessionId, task);
  try {
    return await task;
  } finally {
    if (pendingCompressionTasks.get(sessionId) === task) {
      pendingCompressionTasks.delete(sessionId);
    }
  }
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
