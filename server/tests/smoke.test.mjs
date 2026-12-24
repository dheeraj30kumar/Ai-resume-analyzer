import test from 'node:test';
import assert from 'node:assert/strict';
import { extractTextFromPdf } from '../src/services/pdfService.js';
import { runRagMatching, chunkResumeText, extractJobRequirements } from '../src/services/ragService.js';
import {
  resolveAiConfig,
  extractApiErrorDetails,
  normalizeInterviewEvaluation,
  normalizeJobSearchProfile,
} from '../src/services/aiService.js';
import {
  getPublicRecordingMetadata,
  getRecordingExpiryDate,
  INTERVIEW_RECORDING_RETENTION_MS,
  MAX_INTERVIEW_RECORDING_BYTES,
  MAX_INTERVIEW_RECORDING_UPLOAD_BYTES,
} from '../src/services/interviewRecordingService.js';
import { rankJobRecommendations } from '../src/services/jobRecommendationService.js';

function createSamplePdfBuffer(textLines) {
  const escaped = textLines.map((line) =>
    line.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
  );
  const ops = escaped
    .map((line, idx) => `${idx === 0 ? '72 740 Td' : '0 -16 Td'} (${line}) Tj`)
    .join('\n');
  const streamContent = `BT\n/F1 12 Tf\n${ops}\nET`;

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

test('extractTextFromPdf extracts text and metadata from a PDF buffer', async () => {
  const sampleLines = [
    'Alex Rivera - Senior Full-Stack Engineer',
    'Skills: React, Node.js, Express, MongoDB, Tailwind CSS, Docker',
    'Experience: Built REST APIs and AI RAG pipelines reducing latency by 35 percent',
  ];
  const pdfBuffer = createSamplePdfBuffer(sampleLines);
  const result = await extractTextFromPdf(pdfBuffer);

  assert.equal(result.pageCount, 1);
  assert.ok(result.wordCount >= 15);
  assert.match(result.text, /Alex Rivera/i);
  assert.match(result.text, /MongoDB/i);
});

test('ragService chunks resume, extracts JD requirements, and scores similarity', async () => {
  const resumeText = `
Alex Rivera
Senior Full-Stack Engineer

Summary
Experienced engineer building React.js, Tailwind CSS, Node.js, Express.js, and MongoDB applications.

Experience
Led architecture of AI-powered search using vector embeddings and RAG pipelines in Node.js.
Implemented CI/CD with Docker and automated testing.

Education
B.S. in Computer Science
  `.trim();

  const jobDescription = `
- 4+ years building web applications with React.js, Tailwind CSS, Node.js, and Express.js.
- Strong MongoDB schema design and indexing experience.
- Experience integrating LLM APIs and RAG vector embeddings.
- Kubernetes and Terraform deployment experience.
  `.trim();

  const chunks = chunkResumeText(resumeText);
  assert.ok(chunks.length >= 1);

  const requirements = extractJobRequirements(jobDescription);
  assert.equal(requirements.length, 4);

  const rag = await runRagMatching({
    resumeText,
    jobDescription,
    provider: 'gemini',
    apiKey: '',
  });

  assert.equal(rag.enabled, true);
  assert.equal(rag.method, 'lexical-tfidf');
  assert.equal(rag.chunkMatches.length, 4);
  assert.ok(rag.averageSimilarity > 0);
});

test('resolveAiConfig supports gemini and openai overrides', () => {
  const g = resolveAiConfig({ provider: 'gemini', apiKey: 'test-g', model: 'gemini-3.8-flash' });
  assert.equal(g.provider, 'gemini');
  assert.equal(g.apiKey, 'test-g');
  assert.equal(g.model, 'gemini-3.8-flash');

  const o = resolveAiConfig({ provider: 'openai', apiKey: 'test-o', model: 'gpt-4o-mini' });
  assert.equal(o.provider, 'openai');
  assert.equal(o.apiKey, 'test-o');
  assert.equal(o.model, 'gpt-4o-mini');
});

test('extractApiErrorDetails parses Gemini JSON 503 error cleanly', () => {
  const err = new Error(
    JSON.stringify({
      error: {
        code: 503,
        message: 'This model is currently experiencing high demand.',
        status: 'UNAVAILABLE',
      },
    })
  );
  const details = extractApiErrorDetails(err);
  assert.equal(details.statusCode, 503);
  assert.equal(details.retryable, true);
  assert.equal(details.message, 'This model is currently experiencing high demand.');
});

test('full interview evaluations normalize every answer and clamp scores', () => {
  const questions = [{ id: 'q1' }, { id: 'q2' }];
  const result = normalizeInterviewEvaluation({
    overallScore: 140,
    summary: '  Clear examples overall.  ',
    strengths: ['Specific result', 'specific result'],
    improvements: ['Add more detail'],
    evaluations: [
      {
        questionIndex: 0,
        score: 120,
        feedback: '  Strong example.  ',
        strengths: ['Specific result'],
      },
      {
        questionIndex: 1,
        score: -5,
        feedback: 'Needs an example.',
        improvements: ['Add more detail'],
      },
    ],
  }, questions);

  assert.deepEqual(result, {
    overallScore: 100,
    summary: 'Clear examples overall.',
    strengths: ['Specific result'],
    improvements: ['Add more detail'],
    evaluations: [
      {
        questionId: 'q1',
        questionIndex: 0,
        score: 100,
        feedback: 'Strong example.',
        strengths: ['Specific result'],
        improvements: [],
      },
      {
        questionId: 'q2',
        questionIndex: 1,
        score: 0,
        feedback: 'Needs an example.',
        strengths: [],
        improvements: ['Add more detail'],
      },
    ],
  });
  assert.throws(
    () => normalizeInterviewEvaluation({}, questions),
    /did not evaluate every interview answer/
  );
});

test('recording metadata expires after 30 days and hides storage IDs', () => {
  const uploadedAt = new Date('2026-02-01T10:00:00.000Z');
  const expiresAt = getRecordingExpiryDate(uploadedAt);
  assert.equal(expiresAt.getTime() - uploadedAt.getTime(), INTERVIEW_RECORDING_RETENTION_MS);
  assert.equal(INTERVIEW_RECORDING_RETENTION_MS, 30 * 24 * 60 * 60 * 1000);
  assert.equal(MAX_INTERVIEW_RECORDING_BYTES, 20 * 1024 * 1024);
  assert.equal(MAX_INTERVIEW_RECORDING_UPLOAD_BYTES, 50 * 1024 * 1024);

  const metadata = getPublicRecordingMetadata({
    fileId: 'private-gridfs-id',
    uploadedAt,
    expiresAt,
  }, uploadedAt);
  assert.deepEqual(metadata, { available: true, uploadedAt, expiresAt });
  assert.deepEqual(
    getPublicRecordingMetadata({ fileId: 'private-gridfs-id', expiresAt }, expiresAt),
    { available: false, uploadedAt: null, expiresAt }
  );
  assert.equal(Object.hasOwn(metadata, 'fileId'), false);
});

test('job profile normalization and matching apply resume and search preferences', () => {
  const profile = normalizeJobSearchProfile({
    jobTitle: 'Frontend Developer',
    technicalSkills: ['React', 'TypeScript', 'React'],
    experienceLevel: 'Senior',
  });
  assert.deepEqual(profile, {
    jobTitle: 'Frontend Developer',
    technicalSkills: ['React', 'TypeScript'],
    experienceLevel: 'Senior',
  });

  const jobs = rankJobRecommendations([
    {
      job_id: 'matching-job',
      job_title: 'Senior Frontend Developer',
      employer_name: 'Acme Software',
      job_city: 'Toronto',
      job_country: 'Canada',
      job_is_remote: true,
      job_employment_type: 'FULLTIME',
      job_min_salary: 110000,
      job_max_salary: 140000,
      job_salary_currency: 'CAD',
      job_salary_period: 'YEAR',
      job_required_experience: { required_experience_in_months: 72 },
      job_description: 'Build React and TypeScript user interfaces.',
      job_apply_link: 'https://example.com/apply',
    },
    {
      job_id: 'wrong-company',
      job_title: 'Senior Frontend Developer',
      employer_name: 'Other Company',
      job_is_remote: true,
      job_employment_type: 'FULLTIME',
      job_description: 'React and TypeScript.',
    },
    {
      job_id: 'wrong-workplace',
      job_title: 'Senior Frontend Developer',
      employer_name: 'Acme Software',
      job_is_remote: false,
      job_employment_type: 'FULLTIME',
      job_description: 'React and TypeScript.',
    },
    {
      job_id: 'salary-not-listed',
      job_title: 'Senior Frontend Developer',
      employer_name: 'Acme Software',
      job_is_remote: true,
      job_employment_type: 'FULLTIME',
      job_description: 'React and TypeScript.',
    },
  ], profile, {
    company: 'Acme',
    workplaceType: 'remote',
    employmentType: 'fulltime',
    salaryMin: 100000,
    salaryMax: 150000,
    salaryCurrency: 'CAD',
  });

  assert.equal(jobs.length, 2);
  assert.equal(jobs[0].id, 'matching-job');
  assert.deepEqual(jobs[0].matchedSkills, ['React', 'TypeScript']);
  assert.equal(jobs[0].employmentType, 'Full-time');
  assert.equal(jobs[0].salary.annualMin, 110000);
  assert.equal(jobs[1].id, 'salary-not-listed');
  assert.equal(jobs[1].salary.min, null);
});
