import { GoogleGenAI } from '@google/genai';
import OpenAI from 'openai';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'will', 'your',
  'you', 'are', 'our', 'not', 'but', 'all', 'can', 'has', 'was', 'were',
  'into', 'over', 'such', 'able', 'well', 'work', 'role', 'team', 'years',
  'experience', 'including', 'required', 'preferred', 'strong', 'skills',
]);

/**
 * Split resume text into overlapping semantic chunks while preserving line/paragraph context.
 */
export function chunkResumeText(text, maxChunkSize = 550, overlap = 100) {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p.length > 20);

  const chunks = [];
  let buffer = '';

  for (const para of paragraphs) {
    if ((buffer + '\n\n' + para).trim().length <= maxChunkSize) {
      buffer = buffer ? `${buffer}\n\n${para}` : para;
    } else {
      if (buffer) {
        chunks.push(buffer.trim());
      }
      if (para.length <= maxChunkSize) {
        buffer = para;
      } else {
        // Slice long paragraphs with overlap
        let start = 0;
        while (start < para.length) {
          const end = Math.min(start + maxChunkSize, para.length);
          chunks.push(para.slice(start, end).trim());
          if (end >= para.length) break;
          start += maxChunkSize - overlap;
        }
        buffer = '';
      }
    }
  }

  if (buffer.trim()) {
    chunks.push(buffer.trim());
  }

  return chunks.slice(0, 30);
}

/**
 * Extract key requirement clauses from a job description.
 */
export function extractJobRequirements(jobDescription) {
  const rawLines = jobDescription
    .split(/\n+/)
    .map((line) => line.replace(/^[\s•\-*\d.)]+/, '').trim())
    .filter((line) => line.length >= 18);

  const clauses = [];
  for (const line of rawLines) {
    if (line.length > 220) {
      const sentences = line
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 18);
      clauses.push(...sentences);
    } else {
      clauses.push(line);
    }
  }

  const deduped = [];
  const seen = new Set();
  for (const clause of clauses) {
    const key = clause.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(clause);
    }
    if (deduped.length >= 12) break;
  }

  return deduped;
}

function cosineSimilarity(vecA, vecB) {
  if (!vecA || !vecB || vecA.length !== vecB.length || vecA.length === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
    magA += vecA[i] * vecA[i];
    magB += vecB[i] * vecB[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}

function tokenize(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

function computeLexicalMatch(requirements, resumeChunks) {
  const allDocs = [...requirements, ...resumeChunks];
  const docTokens = allDocs.map(tokenize);
  const df = new Map();

  for (const tokens of docTokens) {
    const unique = new Set(tokens);
    for (const token of unique) {
      df.set(token, (df.get(token) || 0) + 1);
    }
  }

  const totalDocs = allDocs.length || 1;
  const toTfIdf = (tokens) => {
    const tf = new Map();
    for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
    const vec = new Map();
    for (const [t, count] of tf.entries()) {
      const idf = Math.log((totalDocs + 1) / ((df.get(t) || 0) + 1)) + 1;
      vec.set(t, (count / tokens.length) * idf);
    }
    return vec;
  };

  const mapCosine = (a, b) => {
    let dot = 0;
    let magA = 0;
    let magB = 0;
    for (const v of a.values()) magA += v * v;
    for (const v of b.values()) magB += v * v;
    for (const [k, v] of a.entries()) {
      if (b.has(k)) dot += v * b.get(k);
    }
    const denom = Math.sqrt(magA) * Math.sqrt(magB);
    return denom === 0 ? 0 : dot / denom;
  };

  const reqVecs = requirements.map((r) => toTfIdf(tokenize(r)));
  const chunkVecs = resumeChunks.map((c) => toTfIdf(tokenize(c)));

  return { reqVecs, chunkVecs, similarityFn: mapCosine };
}

async function generateNeuralEmbeddings(texts, { provider, apiKey, model }) {
  if (provider === 'gemini') {
    const ai = new GoogleGenAI({ apiKey });
    const configured = model || process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001';
    const candidates = [...new Set([configured, 'gemini-embedding-001', 'text-embedding-004'])];
    let lastError = null;

    for (const embeddingModel of candidates) {
      try {
        const response = await ai.models.embedContent({
          model: embeddingModel,
          contents: texts,
        });
        const vectors = (response?.embeddings || []).map((item) => item.values || []);
        if (vectors.length !== texts.length || vectors.some((v) => v.length === 0)) {
          throw new Error('Incomplete Gemini embedding vectors returned');
        }
        return { vectors, embeddingModel };
      } catch (err) {
        lastError = err;
      }
    }

    throw lastError || new Error('Gemini embedding generation failed');
  }

  const client = new OpenAI({ apiKey });
  const embeddingModel = model || process.env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small';
  const response = await client.embeddings.create({
    model: embeddingModel,
    input: texts,
  });
  const vectors = (response?.data || [])
    .sort((a, b) => a.index - b.index)
    .map((d) => d.embedding || []);
  if (vectors.length !== texts.length) {
    throw new Error('Incomplete OpenAI embedding vectors returned');
  }
  return { vectors, embeddingModel };
}

/**
 * Run RAG semantic chunk matching between resume text and job description requirements.
 */
export async function runRagMatching({ resumeText, jobDescription, provider, apiKey }) {
  const resumeChunks = chunkResumeText(resumeText);
  const requirements = extractJobRequirements(jobDescription);

  if (resumeChunks.length === 0 || requirements.length === 0) {
    return {
      enabled: false,
      embeddingModel: '',
      method: 'disabled',
      averageSimilarity: 0,
      resumeChunksCount: resumeChunks.length,
      chunkMatches: [],
      promptContext: 'No RAG chunks available for comparison.',
    };
  }

  let method = 'lexical-tfidf';
  let embeddingModel = 'local-tfidf-cosine';
  let reqVectors = [];
  let chunkVectors = [];
  let simFn = cosineSimilarity;

  if (apiKey) {
    try {
      const combined = [...requirements, ...resumeChunks];
      const result = await generateNeuralEmbeddings(combined, { provider, apiKey });
      reqVectors = result.vectors.slice(0, requirements.length);
      chunkVectors = result.vectors.slice(requirements.length);
      embeddingModel = result.embeddingModel;
      method = 'vector-embeddings';
    } catch (err) {
      console.warn(`[RAG] Neural embedding fallback to TF-IDF (${err.message})`);
      const lexical = computeLexicalMatch(requirements, resumeChunks);
      reqVectors = lexical.reqVecs;
      chunkVectors = lexical.chunkVecs;
      simFn = lexical.similarityFn;
    }
  } else {
    const lexical = computeLexicalMatch(requirements, resumeChunks);
    reqVectors = lexical.reqVecs;
    chunkVectors = lexical.chunkVecs;
    simFn = lexical.similarityFn;
  }

  const strongThreshold = method === 'vector-embeddings' ? 0.68 : 0.35;
  const partialThreshold = method === 'vector-embeddings' ? 0.48 : 0.16;

  const chunkMatches = requirements.map((req, rIdx) => {
    let bestScore = -1;
    let bestChunk = '';

    for (let cIdx = 0; cIdx < resumeChunks.length; cIdx++) {
      const score = simFn(reqVectors[rIdx], chunkVectors[cIdx]);
      if (score > bestScore) {
        bestScore = score;
        bestChunk = resumeChunks[cIdx];
      }
    }

    const clamped = Math.max(0, Math.min(1, Number.isFinite(bestScore) ? bestScore : 0));
    const status =
      clamped >= strongThreshold ? 'strong' : clamped >= partialThreshold ? 'partial' : 'weak';

    return {
      requirement: req,
      matchedResumeChunk: bestChunk.length > 260 ? `${bestChunk.slice(0, 257)}...` : bestChunk,
      similarityScore: Math.round(clamped * 100),
      status,
    };
  });

  const averageSimilarity =
    chunkMatches.length > 0
      ? Math.round(
          chunkMatches.reduce((sum, item) => sum + item.similarityScore, 0) / chunkMatches.length
        )
      : 0;

  const promptContext = chunkMatches
    .map(
      (m, idx) =>
        `[Req ${idx + 1}] (${m.status.toUpperCase()}, ${m.similarityScore}% semantic match): "${m.requirement}" -> Closest resume evidence: "${m.matchedResumeChunk.replace(/\n+/g, ' ')}"`
    )
    .join('\n');

  return {
    enabled: true,
    embeddingModel,
    method,
    averageSimilarity,
    resumeChunksCount: resumeChunks.length,
    chunkMatches,
    promptContext,
  };
}
