import mongoose from 'mongoose';

let dbError = null;

export async function connectDB() {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ai_resume_analyzer';

  mongoose.connection.on('connected', () => {
    dbError = null;
    console.log('[MongoDB] Connected successfully');
  });

  mongoose.connection.on('error', (err) => {
    dbError = err.message;
    console.error('[MongoDB] Connection error:', err.message);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[MongoDB] Disconnected');
  });

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000,
    });
    return true;
  } catch (err) {
    dbError = err.message;
    console.warn('[MongoDB] Initial connection failed:', err.message);
    console.warn('[MongoDB] Ensure MongoDB is running to persist analysis history.');
    return false;
  }
}

export function isDbConnected() {
  return mongoose.connection.readyState === 1;
}

export function getDbStatus() {
  return {
    connected: isDbConnected(),
    readyState: mongoose.connection.readyState,
    error: dbError,
  };
}
