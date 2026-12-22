import { useState, useRef, useEffect } from 'react';
import {
  UploadCloud,
  FileText,
  Sparkles,
  RefreshCw,
  Copy,
  Check,
  Download,
  Lightbulb,
  Eye,
  EyeOff,
  Briefcase,
  GraduationCap,
  FolderGit2,
  Award,
  Loader2,
  AlertCircle,
  MessageSquarePlus,
  X,
  Clock,
  Trash2,
} from 'lucide-react';
import {
  generateInterviewQuestions,
  regenerateInterviewQuestion,
  fetchInterviewHistory,
  fetchInterviewSession,
  deleteInterviewSession,
} from '../api/interviewApi';
import { exportInterviewToPdf } from '../utils/exportInterviewPdf';

const ALL_CATEGORIES = [
  'Technical',
  'Project-Based',
  'Experience-Based',
  'HR',
  'Problem-Solving',
  'Role-Specific',
];

const DIFFICULTIES = ['Beginner', 'Intermediate', 'Advanced'];
const COUNTS = [5, 10, 15, 20];

const DIFFICULTY_STYLES = {
  Beginner: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Intermediate: 'bg-amber-50 text-amber-700 border-amber-200',
  Advanced: 'bg-rose-50 text-rose-700 border-rose-200',
};

const CATEGORY_STYLES = {
  Technical: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  'Project-Based': 'bg-violet-50 text-violet-700 border-violet-200',
  'Experience-Based': 'bg-sky-50 text-sky-700 border-sky-200',
  HR: 'bg-teal-50 text-teal-700 border-teal-200',
  'Problem-Solving': 'bg-orange-50 text-orange-700 border-orange-200',
  'Role-Specific': 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200',
};

export function InterviewGenerator({ settings, currentAnalysis, dbConnected }) {
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [useExistingResume, setUseExistingResume] = useState(false);

  const [jobRole, setJobRole] = useState(currentAnalysis?.jobTitle || '');
  const [categories, setCategories] = useState([
    'Technical',
    'Project-Based',
    'Experience-Based',
    'Problem-Solving',
  ]);
  const [difficulty, setDifficulty] = useState('Intermediate');
  const [count, setCount] = useState(10);

  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');
  const [session, setSession] = useState(null);
  const [historyItems, setHistoryItems] = useState([]);
  const [historyError, setHistoryError] = useState('');
  const [activeResumeText, setActiveResumeText] = useState('');

  const [categoryFilter, setCategoryFilter] = useState('All');
  const [visibleHints, setVisibleHints] = useState({});
  const [visibleAnswers, setVisibleAnswers] = useState({});
  const [regeneratingId, setRegeneratingId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [copiedAll, setCopiedAll] = useState(false);

  const hasLoadedAnalysis = Boolean(currentAnalysis?.extractedText);

  useEffect(() => {
    if (!dbConnected) return undefined;
    let active = true;
    fetchInterviewHistory()
      .then(({ items }) => {
        if (active) {
          setHistoryItems(items || []);
          setHistoryError('');
        }
      })
      .catch((err) => {
        if (active) setHistoryError(err.message);
      });
    return () => {
      active = false;
    };
  }, [dbConnected]);

  const handleFileSelect = (selected) => {
    if (!selected) return;
    const isValid = /\.(pdf|docx)$/i.test(selected.name);
    if (!isValid) {
      setError('Please upload a PDF or DOCX resume file.');
      return;
    }
    setError('');
    setUseExistingResume(false);
    setFile(selected);
  };

  const toggleCategory = (cat) => {
    setCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleGenerate = async (avoidDuplicates = false) => {
    if (!jobRole.trim()) {
      setError('Please enter a target job role.');
      return;
    }
    if (categories.length === 0) {
      setError('Please select at least one question category.');
      return;
    }

    const resumeTextToUse = useExistingResume
      ? currentAnalysis?.extractedText || ''
      : !file && activeResumeText
        ? activeResumeText
        : '';

    if (!file && !resumeTextToUse) {
      setError('Please upload a PDF or DOCX resume first.');
      return;
    }

    setError('');
    setIsGenerating(true);

    try {
      const existingQuestions =
        avoidDuplicates && session?.questions
          ? session.questions.map((q) => q.question)
          : [];

      const res = await generateInterviewQuestions({
        file: useExistingResume ? null : file,
        resumeText: resumeTextToUse,
        fileName: useExistingResume
          ? currentAnalysis?.fileName
          : file?.name || session?.fileName,
        jobRole: jobRole.trim(),
        categories,
        difficulty,
        count,
        existingQuestions,
        provider: settings.provider,
        model: settings.model,
        apiKey: settings.apiKey,
      });

      setSession(res.session);
      if (res.resumeText) setActiveResumeText(res.resumeText);
      setCategoryFilter('All');
      setVisibleHints({});
      setVisibleAnswers({});
      if (res.savedToDb) {
        try {
          const history = await fetchInterviewHistory();
          setHistoryItems(history.items || []);
          setHistoryError('');
        } catch (err) {
          setHistoryError(err.message);
        }
      }
    } catch (err) {
      setError(err.message || 'Failed to generate interview questions.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSelectHistory = async (id) => {
    setError('');
    try {
      const { session: savedSession } = await fetchInterviewSession(id);
      setSession(savedSession);
      setActiveResumeText('');
      setCategoryFilter('All');
      setVisibleHints({});
      setVisibleAnswers({});
    } catch (err) {
      setError(err.message || 'Failed to load interview session.');
    }
  };

  const handleDeleteHistory = async (id) => {
    try {
      await deleteInterviewSession(id);
      setHistoryItems((items) => items.filter((item) => item._id !== id));
      if (session?._id === id) setSession(null);
    } catch (err) {
      setHistoryError(err.message || 'Failed to delete interview session.');
    }
  };

  const handleRegenerateSingle = async (targetQ) => {
    if (!activeResumeText || !session) return;
    setRegeneratingId(targetQ.id);
    setError('');

    try {
      const existingQuestions = session.questions.map((q) => q.question);
      const res = await regenerateInterviewQuestion({
        resumeText: activeResumeText,
        jobRole: session.jobRole,
        category: targetQ.category,
        difficulty: targetQ.difficulty,
        existingQuestions,
        targetQuestion: targetQ.question,
        provider: settings.provider,
        model: settings.model,
        apiKey: settings.apiKey,
      });

      setSession((prev) => ({
        ...prev,
        questions: prev.questions.map((q) =>
          q.id === targetQ.id ? { ...res.question, id: targetQ.id } : q
        ),
      }));
    } catch (err) {
      setError(err.message || 'Failed to regenerate question.');
    } finally {
      setRegeneratingId(null);
    }
  };

  const handleCopyQuestion = async (q) => {
    const text = [
      `[${q.category} | ${q.difficulty}] ${q.question}`,
      q.expectedAnswerPoints?.length
        ? `Expected Answer Points:\n${q.expectedAnswerPoints.map((p) => `- ${p}`).join('\n')}`
        : '',
      q.hint ? `Hint: ${q.hint}` : '',
      q.followUpQuestion ? `Follow-up: ${q.followUpQuestion}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(q.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyAll = async () => {
    if (!session?.questions?.length) return;
    const text = session.questions
      .map(
        (q, i) =>
          `Q${i + 1}. [${q.category} | ${q.difficulty}] ${q.question}\n` +
          (q.expectedAnswerPoints?.length
            ? `Expected Answer Points:\n${q.expectedAnswerPoints.map((p) => `  - ${p}`).join('\n')}\n`
            : '') +
          (q.followUpQuestion ? `Follow-up: ${q.followUpQuestion}\n` : '')
      )
      .join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const filteredQuestions =
    session?.questions?.filter(
      (q) => categoryFilter === 'All' || q.category === categoryFilter
    ) || [];

  const profile = session?.resumeProfile || {};

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Configuration Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Resume Upload */}
          <div className="space-y-3 lg:col-span-5">
            <div className="flex items-center justify-between">
              <label className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                1. Upload Resume (PDF or DOCX)
              </label>
              {(file || useExistingResume) && (
                <button
                  type="button"
                  onClick={() => {
                    setFile(null);
                    setUseExistingResume(false);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-rose-600"
                >
                  <X className="h-3.5 w-3.5" /> Clear
                </button>
              )}
            </div>

            {hasLoadedAnalysis && (
              <button
                type="button"
                onClick={() => {
                  setUseExistingResume(true);
                  setFile(null);
                  if (!jobRole && currentAnalysis?.jobTitle) {
                    setJobRole(currentAnalysis.jobTitle);
                  }
                }}
                className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2 text-left text-xs font-medium transition ${
                  useExistingResume
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span className="truncate">
                  Use loaded resume: <strong>{currentAnalysis.fileName}</strong>
                </span>
                <span className="shrink-0 font-semibold">
                  {useExistingResume ? 'Selected' : 'Use'}
                </span>
              </button>
            )}

            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFileSelect(e.dataTransfer.files?.[0]);
              }}
              onClick={() => inputRef.current?.click()}
              className={`flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-4 text-center transition ${
                file
                  ? 'border-emerald-300 bg-emerald-50/40'
                  : 'border-slate-300 bg-slate-50/70 hover:border-indigo-400 hover:bg-indigo-50/30'
              }`}
            >
              <input
                ref={inputRef}
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={(e) => handleFileSelect(e.target.files?.[0])}
                className="hidden"
              />
              {file ? (
                <>
                  <FileText className="h-7 w-7 text-emerald-600" />
                  <p className="mt-2 max-w-full truncate text-sm font-semibold text-slate-900">
                    {file.name}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {(file.size / 1024).toFixed(1)} KB • Click to replace
                  </p>
                </>
              ) : (
                <>
                  <UploadCloud className="h-7 w-7 text-indigo-600" />
                  <p className="mt-2 text-sm font-medium text-slate-800">
                    Drop PDF or DOCX here, or <span className="text-indigo-600">browse</span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">Up to 10 MB</p>
                </>
              )}
            </div>
          </div>

          {/* Interview Options */}
          <div className="space-y-4 lg:col-span-7">
            <div>
              <label className="block text-sm font-semibold text-slate-800">
                2. Target Job Role
              </label>
              <input
                type="text"
                value={jobRole}
                onChange={(e) => setJobRole(e.target.value)}
                placeholder="e.g., Senior Full-Stack Engineer, Data Scientist, Product Manager"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-800"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="text-sm font-semibold text-slate-800">
                  3. Question Categories
                </label>
                <div className="flex gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setCategories(ALL_CATEGORIES)}
                    className="font-medium text-indigo-600 hover:text-indigo-700"
                  >
                    Select All
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => setCategories([])}
                    className="font-medium text-slate-500 hover:text-slate-700"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {ALL_CATEGORIES.map((cat) => {
                  const selected = categories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleCategory(cat)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                        selected
                          ? 'accent-border accent-bg'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-semibold text-slate-800">Difficulty</label>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                  {DIFFICULTIES.map((level) => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setDifficulty(level)}
                      className={`rounded-lg border py-2 text-xs font-medium transition ${
                        difficulty === level
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-600'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {level}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800">
                  Number of Questions
                </label>
                <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                  {COUNTS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setCount(n)}
                      className={`rounded-lg border py-2 text-xs font-semibold transition ${
                        count === n
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-600'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => handleGenerate(false)}
                disabled={isGenerating}
                className="accent-bg inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition disabled:cursor-not-allowed disabled:bg-slate-300 dark:disabled:bg-slate-700"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Generating Questions...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Generate Interview Questions
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Saved Interview Sessions */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Interview History</h2>
            <p className="mt-0.5 text-xs text-slate-500">Saved sessions from your account</p>
          </div>
          <Clock className="accent-text h-4 w-4" />
        </div>
        {historyError && <p role="alert" className="mt-3 text-xs text-rose-700">{historyError}</p>}
        {!dbConnected ? (
          <p className="mt-3 rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
            Connect MongoDB to save and browse interview sessions.
          </p>
        ) : historyItems.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
            Generated interview sessions will appear here.
          </p>
        ) : (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {historyItems.map((item) => (
              <div
                key={item._id}
                className={`flex items-center gap-2 rounded-xl border p-3 transition ${
                  session?._id === item._id
                    ? 'accent-border accent-soft-bg'
                    : 'accent-hover border-slate-200 bg-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectHistory(item._id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <span className="block truncate text-xs font-semibold text-slate-900">{item.jobRole}</span>
                  <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                    {item.fileName} · {item.requestedCount} questions · {new Date(item.createdAt).toLocaleDateString()}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteHistory(item._id)}
                  title="Delete interview session"
                  aria-label={`Delete interview session for ${item.jobRole}`}
                  className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Results Section */}
      {session && (
        <div className="space-y-6">
          {/* Extracted Resume Profile Summary */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Personalized Interview Prep: {session.jobRole}
                </h2>
                <p className="text-xs text-slate-500">
                  Resume: {session.fileName} • {session.difficulty} • Model: {session.modelUsed}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleGenerate(true)}
                  disabled={isGenerating || (!file && !activeResumeText && !useExistingResume)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
                  Regenerate All
                </button>
                <button
                  type="button"
                  onClick={handleCopyAll}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {copiedAll ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedAll ? 'Copied All' : 'Copy All'}
                </button>
                <button
                  type="button"
                  onClick={() => exportInterviewToPdf(session)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download PDF
                </button>
              </div>
            </div>

            {profile.candidateSummary && (
              <p className="mt-3 text-sm leading-relaxed text-slate-700">
                {profile.candidateSummary}
              </p>
            )}

            {profile.detectedSkills?.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Detected Skills
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {profile.detectedSkills.map((skill, idx) => (
                    <span
                      key={idx}
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
              {profile.experience?.length > 0 && (
                <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Briefcase className="h-3.5 w-3.5 text-indigo-600" /> Experience
                  </p>
                  <ul className="mt-1.5 space-y-1 text-xs text-slate-600">
                    {profile.experience.slice(0, 3).map((item, i) => (
                      <li key={i}>• {item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {profile.projects?.length > 0 && (
                <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <FolderGit2 className="h-3.5 w-3.5 text-violet-600" /> Projects
                  </p>
                  <ul className="mt-1.5 space-y-1 text-xs text-slate-600">
                    {profile.projects.slice(0, 3).map((item, i) => (
                      <li key={i}>• {item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {profile.internships?.length > 0 && (
                <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Award className="h-3.5 w-3.5 text-teal-600" /> Internships
                  </p>
                  <ul className="mt-1.5 space-y-1 text-xs text-slate-600">
                    {profile.internships.slice(0, 3).map((item, i) => (
                      <li key={i}>• {item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {profile.education?.length > 0 && (
                <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <GraduationCap className="h-3.5 w-3.5 text-amber-600" /> Education
                  </p>
                  <ul className="mt-1.5 space-y-1 text-xs text-slate-600">
                    {profile.education.slice(0, 3).map((item, i) => (
                      <li key={i}>• {item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          {/* Category Filter Bar */}
          <div className="flex flex-wrap items-center gap-2">
            {['All', ...new Set(session.questions.map((q) => q.category))].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  categoryFilter === cat
                    ? 'accent-border accent-bg'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Question Cards */}
          <div className="space-y-4">
            {filteredQuestions.map((q, idx) => {
              const showHint = Boolean(visibleHints[q.id]);
              const showAnswer = Boolean(visibleAnswers[q.id]);
              const isRegenerating = regeneratingId === q.id;

              return (
                <div
                  key={q.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                        {idx + 1}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          CATEGORY_STYLES[q.category] || 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {q.category}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          DIFFICULTY_STYLES[q.difficulty] || DIFFICULTY_STYLES.Intermediate
                        }`}
                      >
                        {q.difficulty}
                      </span>
                      {q.groundedIn && (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                          Grounded in: {q.groundedIn}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopyQuestion(q)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        {copiedId === q.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedId === q.id ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRegenerateSingle(q)}
                        disabled={!activeResumeText || isRegenerating}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${isRegenerating ? 'animate-spin' : ''}`} />
                        Regenerate
                      </button>
                    </div>
                  </div>

                  <p className="mt-3 text-base font-semibold leading-snug text-slate-900">
                    {q.question}
                  </p>

                  <div className="mt-4 flex flex-wrap gap-2">
                    {q.hint && (
                      <button
                        type="button"
                        onClick={() =>
                          setVisibleHints((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100/70"
                      >
                        <Lightbulb className="h-3.5 w-3.5" />
                        {showHint ? 'Hide Hint' : 'Show Hint'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        setVisibleAnswers((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-medium text-indigo-800 hover:bg-indigo-100/70"
                    >
                      {showAnswer ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                      {showAnswer ? 'Hide Answer Guide & Follow-up' : 'Show Answer Guide & Follow-up'}
                    </button>
                  </div>

                  {showHint && q.hint && (
                    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3 text-xs leading-relaxed text-amber-900">
                      <span className="font-semibold">Hint: </span>
                      {q.hint}
                    </div>
                  )}

                  {showAnswer && (
                    <div className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                      {q.expectedAnswerPoints?.length > 0 && (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Expected Answer Points
                          </p>
                          <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-slate-700">
                            {q.expectedAnswerPoints.map((pt, pIdx) => (
                              <li key={pIdx} className="flex items-start gap-2">
                                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                                <span>{pt}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {q.followUpQuestion && (
                        <div className="border-t border-slate-200 pt-2.5">
                          <p className="flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
                            <MessageSquarePlus className="h-3.5 w-3.5" />
                            Follow-up Question
                          </p>
                          <p className="mt-1 text-xs text-slate-700">{q.followUpQuestion}</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
