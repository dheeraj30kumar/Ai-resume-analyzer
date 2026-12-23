import mongoose from 'mongoose';

const questionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    question: { type: String, required: true },
    category: { type: String, required: true },
    difficulty: { type: String, required: true },
    groundedIn: { type: String, default: '' },
    expectedAnswerPoints: { type: [String], default: [] },
    hint: { type: String, default: '' },
    followUpQuestion: { type: String, default: '' },
  },
  { _id: false }
);

const recordingSchema = new mongoose.Schema(
  {
    consentedAt: { type: Date, default: null },
    fileId: { type: mongoose.Schema.Types.ObjectId, default: null },
    contentType: { type: String, default: '' },
    size: { type: Number, default: 0 },
    uploadedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
  },
  { _id: false }
);

const voiceEvaluationItemSchema = new mongoose.Schema(
  {
    questionId: { type: String, required: true },
    questionIndex: { type: Number, required: true },
    score: { type: Number, min: 0, max: 100, required: true },
    feedback: { type: String, required: true },
    strengths: { type: [String], default: [] },
    improvements: { type: [String], default: [] },
  },
  { _id: false }
);

const voiceEvaluationSchema = new mongoose.Schema(
  {
    overallScore: { type: Number, min: 0, max: 100, required: true },
    summary: { type: String, required: true },
    strengths: { type: [String], default: [] },
    improvements: { type: [String], default: [] },
    evaluations: { type: [voiceEvaluationItemSchema], default: [] },
    modelUsed: { type: String, default: '' },
    evaluatedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const interviewSessionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    fileName: { type: String, default: 'Resume Text' },
    jobRole: { type: String, required: true, trim: true },
    categories: { type: [String], default: [] },
    difficulty: { type: String, required: true },
    requestedCount: { type: Number, required: true },
    provider: { type: String, enum: ['gemini', 'openai'], required: true },
    modelUsed: { type: String, required: true },
    resumeProfile: {
      candidateSummary: { type: String, default: '' },
      detectedSkills: { type: [String], default: [] },
      experience: { type: [String], default: [] },
      education: { type: [String], default: [] },
      internships: { type: [String], default: [] },
      projects: { type: [String], default: [] },
    },
    questions: { type: [questionSchema], default: [] },
    recording: { type: recordingSchema, default: null },
    voiceEvaluation: { type: voiceEvaluationSchema, default: null },
  },
  { timestamps: true }
);

interviewSessionSchema.index({ createdAt: -1 });
interviewSessionSchema.index({ userId: 1, createdAt: -1 });

export const InterviewSession = mongoose.model('InterviewSession', interviewSessionSchema);
