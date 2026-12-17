import { useState, useRef } from 'react';
import {
  UploadCloud,
  FileText,
  Sparkles,
  Eye,
  ChevronDown,
  ChevronUp,
  Briefcase,
  Loader2,
  X,
} from 'lucide-react';
import { extractPdfPreview } from '../api/resumeApi';

const SAMPLE_JD = {
  title: 'Senior Full-Stack Engineer (React & Node.js)',
  description: `We are seeking a Senior Full-Stack Engineer to architect and scale modern web applications.

Responsibilities:
- Design and build responsive React.js + Tailwind CSS user interfaces with strong attention to accessibility and performance.
- Architect RESTful APIs and microservices using Node.js, Express.js, and MongoDB.
- Integrate LLM/AI workflows (OpenAI or Gemini APIs), vector embeddings, and retrieval-augmented generation (RAG) pipelines.
- Collaborate closely with product managers, designers, and QA in an Agile environment.
- Own CI/CD pipelines, automated testing (Jest/Vitest), Docker containerization, and cloud deployments (AWS or GCP).

Requirements:
- 4+ years of experience with JavaScript/TypeScript, React.js, Node.js, and Express.js.
- Strong proficiency with MongoDB schema design, indexing, and aggregation pipelines.
- Experience with LLM APIs, prompt engineering, and semantic search/RAG is a strong plus.
- Excellent communication, mentoring, and problem-solving skills.`,
};

export function UploadPanel({
  file,
  onFileChange,
  jobTitle,
  onJobTitleChange,
  jobDescription,
  onJobDescriptionChange,
  onAnalyze,
  isAnalyzing,
  analysisStep,
}) {
  const inputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [previewError, setPreviewError] = useState('');

  const selectFile = (selected) => {
    if (!selected) return;
    if (selected.type !== 'application/pdf' && !/\.pdf$/i.test(selected.name)) {
      setPreviewError('Please select a valid PDF file (.pdf).');
      return;
    }
    setPreviewError('');
    setPreviewData(null);
    setShowPreview(false);
    onFileChange(selected);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) selectFile(dropped);
  };

  const handlePreviewText = async () => {
    if (!file) return;
    if (previewData) {
      setShowPreview((v) => !v);
      return;
    }
    setIsPreviewLoading(true);
    setPreviewError('');
    try {
      const data = await extractPdfPreview(file);
      setPreviewData(data);
      setShowPreview(true);
    } catch (err) {
      setPreviewError(err.message || 'Failed to extract PDF text.');
    } finally {
      setIsPreviewLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* PDF Upload Section */}
        <div className="space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between">
            <label className="text-sm font-semibold text-slate-800 dark:text-slate-200">1. Upload PDF Resume</label>
            {file && (
              <button
                type="button"
                onClick={() => {
                  onFileChange(null);
                  setPreviewData(null);
                  setShowPreview(false);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-rose-600"
              >
                <X className="h-3.5 w-3.5" /> Clear
              </button>
            )}
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => inputRef.current?.click()}
            className={`flex min-h-44 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-5 text-center transition ${
              isDragging
                ? 'border-indigo-500 bg-indigo-50/70'
                : file
                  ? 'border-emerald-300 bg-emerald-50/40'
                  : 'border-slate-300 bg-slate-50/70 hover:border-indigo-400 hover:bg-indigo-50/30'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => selectFile(e.target.files?.[0])}
              className="hidden"
            />
            {file ? (
              <>
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                  <FileText className="h-6 w-6" />
                </div>
                <p className="mt-3 max-w-full truncate text-sm font-semibold text-slate-900">
                  {file.name}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {(file.size / 1024).toFixed(1)} KB • Click or drop to replace
                </p>
              </>
            ) : (
              <>
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-indigo-100 text-indigo-600">
                  <UploadCloud className="h-6 w-6" />
                </div>
                <p className="mt-3 text-sm font-medium text-slate-800">
                  Drop your PDF resume here, or <span className="text-indigo-600">browse</span>
                </p>
                <p className="mt-1 text-xs text-slate-500">PDF up to 10 MB • Selectable text</p>
              </>
            )}
          </div>

          {file && (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handlePreviewText}
                disabled={isPreviewLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                {isPreviewLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
                {showPreview ? 'Hide Extracted Text' : 'Preview Extracted Text'}
                {showPreview ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
              {previewData && (
                <span className="text-xs text-slate-500">
                  {previewData.pageCount} pg • {previewData.wordCount} words
                </span>
              )}
            </div>
          )}

          {previewError && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{previewError}</p>
          )}
        </div>

        {/* Job Description Section */}
        <div className="space-y-3 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
              <Briefcase className="h-4 w-4 text-indigo-600" />
              2. Target Job Description
            </label>
            <button
              type="button"
              onClick={() => {
                onJobTitleChange(SAMPLE_JD.title);
                onJobDescriptionChange(SAMPLE_JD.description);
              }}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              Load Sample Job Description
            </button>
          </div>

          <input
            type="text"
            value={jobTitle}
            onChange={(e) => onJobTitleChange(e.target.value)}
            placeholder="Target Job Title (e.g., Senior Full-Stack Developer)"
            className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-800"
          />

          <textarea
            rows={5}
            value={jobDescription}
            onChange={(e) => onJobDescriptionChange(e.target.value)}
            placeholder="Paste the full job description, responsibilities, and required qualifications here..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-800"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-slate-500">
              {isAnalyzing ? analysisStep : 'Extracts text, runs RAG matching, generates ATS & JD audit, and saves to MongoDB.'}
            </p>
            <button
              type="button"
              onClick={onAnalyze}
              disabled={isAnalyzing || !file || jobDescription.trim().length < 20}
              className="accent-bg inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition disabled:cursor-not-allowed disabled:bg-slate-300 dark:disabled:bg-slate-700"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Analyzing...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Analyze Resume
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {showPreview && previewData && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Extracted PDF Text Preview
            </span>
            <span className="text-xs text-slate-500">
              {previewData.pageCount} page(s) • {previewData.wordCount} words
            </span>
          </div>
          <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-slate-700">
            {previewData.extractedText}
          </pre>
        </div>
      )}
    </div>
  );
}
