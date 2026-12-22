import mongoose from 'mongoose';

const missingSkillSchema = new mongoose.Schema(
  {
    skill: { type: String, required: true },
    priority: { type: String, enum: ['high', 'medium', 'low'], default: 'medium' },
    reason: { type: String, default: '' },
  },
  { _id: false }
);

const sectionCompletenessSchema = new mongoose.Schema(
  {
    section: { type: String, required: true },
    present: { type: Boolean, default: false },
    feedback: { type: String, default: '' },
  },
  { _id: false }
);

const improvementSchema = new mongoose.Schema(
  {
    category: { type: String, required: true },
    priority: { type: String, enum: ['high', 'medium', 'low'], default: 'medium' },
    currentIssue: { type: String, default: '' },
    suggestion: { type: String, required: true },
    exampleRewrite: { type: String, default: '' },
  },
  { _id: false }
);

const ragChunkMatchSchema = new mongoose.Schema(
  {
    requirement: { type: String, required: true },
    matchedResumeChunk: { type: String, default: '' },
    similarityScore: { type: Number, default: 0 },
    status: { type: String, enum: ['strong', 'partial', 'weak'], default: 'weak' },
  },
  { _id: false }
);

const analysisSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    fileName: { type: String, required: true, trim: true },
    fileSize: { type: Number, default: 0 },
    pageCount: { type: Number, default: 1 },
    extractedText: { type: String, required: true },
    textWordCount: { type: Number, default: 0 },

    jobTitle: { type: String, default: 'Target Role', trim: true },
    jobDescription: { type: String, required: true },

    provider: { type: String, enum: ['gemini', 'openai'], required: true },
    modelUsed: { type: String, required: true },

    candidateSummary: { type: String, default: '' },
    detectedRole: { type: String, default: '' },

    skills: {
      technical: { type: [String], default: [] },
      nonTechnical: { type: [String], default: [] },
      toolsAndPlatforms: { type: [String], default: [] },
    },

    atsEvaluation: {
      overallScore: { type: Number, min: 0, max: 100, default: 0 },
      formattingScore: { type: Number, min: 0, max: 100, default: 0 },
      keywordMatchScore: { type: Number, min: 0, max: 100, default: 0 },
      impactScore: { type: Number, min: 0, max: 100, default: 0 },
      experienceRelevanceScore: { type: Number, min: 0, max: 100, default: 0 },
      sectionCompleteness: { type: [sectionCompletenessSchema], default: [] },
      strengths: { type: [String], default: [] },
      redFlags: { type: [String], default: [] },
      verdict: { type: String, default: '' },
    },

    jdComparison: {
      matchPercentage: { type: Number, min: 0, max: 100, default: 0 },
      matchedSkills: { type: [String], default: [] },
      missingSkills: { type: [missingSkillSchema], default: [] },
      experienceGap: { type: String, default: '' },
      alignmentSummary: { type: String, default: '' },
    },

    improvements: { type: [improvementSchema], default: [] },

    ragInsights: {
      enabled: { type: Boolean, default: false },
      embeddingModel: { type: String, default: '' },
      method: { type: String, enum: ['vector-embeddings', 'lexical-tfidf', 'disabled'], default: 'disabled' },
      averageSimilarity: { type: Number, default: 0 },
      resumeChunksCount: { type: Number, default: 0 },
      chunkMatches: { type: [ragChunkMatchSchema], default: [] },
    },
  },
  { timestamps: true }
);

analysisSchema.index({ createdAt: -1 });
analysisSchema.index({ userId: 1, createdAt: -1 });
analysisSchema.index({ jobTitle: 'text', fileName: 'text', detectedRole: 'text' });

export const Analysis = mongoose.model('Analysis', analysisSchema);
