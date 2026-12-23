import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  MessageSquareText,
  Search,
  ShieldCheck,
  UserRound,
  Video,
  X,
} from 'lucide-react';
import { AnalysisDashboard } from './AnalysisDashboard';
import {
  fetchAdminAnalyses,
  fetchAdminAnalysis,
  fetchAdminInterviews,
  fetchAdminInterview,
  getAdminInterviewRecordingUrl,
} from '../api/adminApi';

const PAGE_SIZE = 20;

function ownerName(record) {
  return record.userId?.name || 'Unknown user';
}

function ownerEmail(record) {
  return record.userId?.email || 'No account email';
}

function InterviewDetails({ session }) {
  const profile = session.resumeProfile || {};
  const evaluation = session.voiceEvaluation;
  return (
    <div className="space-y-4">
      {session.recording?.available ? (
        <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <div className="flex items-center justify-between gap-3">
            <h4 className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
              <Video className="h-4 w-4" />
              Private interview recording
            </h4>
            <span className="text-xs text-emerald-800">
              Available until {new Date(session.recording.expiresAt).toLocaleDateString()}
            </span>
          </div>
          <video
            controls
            preload="metadata"
            src={getAdminInterviewRecordingUrl(session._id)}
            className="mt-3 aspect-video w-full rounded-lg bg-slate-950"
          >
            Video playback is not supported by this browser.
          </video>
        </section>
      ) : session.recording?.uploadedAt ? (
        <p className="rounded-lg bg-slate-100 p-3 text-xs text-slate-600">
          The interview recording has expired and is no longer available.
        </p>
      ) : null}
      {profile.candidateSummary && (
        <p className="text-sm leading-relaxed text-slate-700">{profile.candidateSummary}</p>
      )}
      {profile.detectedSkills?.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Detected skills</h4>
          <p className="mt-1 text-sm text-slate-700">{profile.detectedSkills.join(', ')}</p>
        </div>
      )}
      {evaluation && (
        <section className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h4 className="text-sm font-semibold text-indigo-950">AI voice interview score</h4>
              <p className="mt-1 text-xs text-indigo-800">
                Evaluated {new Date(evaluation.evaluatedAt).toLocaleString()}
              </p>
            </div>
            <span className="rounded-full bg-white px-3 py-1 text-sm font-bold text-indigo-900">
              {evaluation.overallScore}/100
            </span>
          </div>
          <p className="text-sm leading-relaxed text-slate-700">{evaluation.summary}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <h5 className="text-xs font-semibold uppercase tracking-wide text-slate-600">Strengths</h5>
              {evaluation.strengths?.length
                ? <ul className="mt-1 list-inside list-disc text-xs text-slate-700">{evaluation.strengths.map((item) => <li key={item}>{item}</li>)}</ul>
                : <p className="mt-1 text-xs text-slate-500">None recorded.</p>}
            </div>
            <div>
              <h5 className="text-xs font-semibold uppercase tracking-wide text-slate-600">Areas to improve</h5>
              {evaluation.improvements?.length
                ? <ul className="mt-1 list-inside list-disc text-xs text-slate-700">{evaluation.improvements.map((item) => <li key={item}>{item}</li>)}</ul>
                : <p className="mt-1 text-xs text-slate-500">None recorded.</p>}
            </div>
          </div>
          <div className="space-y-2 border-t border-indigo-200 pt-3">
            <h5 className="text-xs font-semibold uppercase tracking-wide text-slate-600">Per-question scores</h5>
            {(evaluation.evaluations || []).map((item) => {
              const question = session.questions?.[item.questionIndex];
              return (
                <div key={item.questionId} className="rounded-lg bg-white/80 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-xs font-medium text-slate-800">
                      {question?.question || `Question ${item.questionIndex + 1}`}
                    </p>
                    <span className="shrink-0 text-xs font-bold text-indigo-900">{item.score}/100</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.feedback}</p>
                </div>
              );
            })}
          </div>
        </section>
      )}
      <div className="space-y-3">
        <h4 className="text-sm font-semibold text-slate-900">Generated questions ({session.questions?.length || 0})</h4>
        {(session.questions || []).map((question, index) => (
          <article key={question.id || index} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
              <span className="font-semibold text-slate-700">Question {index + 1}</span>
              <span>{question.category}</span>
              <span>{question.difficulty}</span>
            </div>
            <p className="mt-2 text-sm font-medium text-slate-900">{question.question}</p>
            {question.expectedAnswerPoints?.length > 0 && (
              <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-slate-600">
                {question.expectedAnswerPoints.map((point) => <li key={point}>{point}</li>)}
              </ul>
            )}
            {question.hint && <p className="mt-2 text-xs text-slate-500">Hint: {question.hint}</p>}
            {question.followUpQuestion && (
              <p className="mt-2 text-xs text-slate-600">Follow-up: {question.followUpQuestion}</p>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}

export function AdminDashboard() {
  const [kind, setKind] = useState('analyses');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ items: [], pages: 0, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const options = { query, page, limit: PAGE_SIZE };
        const data = kind === 'analyses'
          ? await fetchAdminAnalyses(options)
          : await fetchAdminInterviews(options);
        if (active) setResult(data);
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    }, query ? 250 : 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [kind, page, query]);

  useEffect(() => {
    if (!selectedId) return undefined;

    let active = true;
    const loadDetail = async () => {
      try {
        const data = kind === 'analyses'
          ? await fetchAdminAnalysis(selectedId)
          : await fetchAdminInterview(selectedId);
        if (active) setDetail(kind === 'analyses' ? data.analysis : data.session);
      } catch (err) {
        if (active) setDetailError(err.message);
      } finally {
        if (active) setDetailLoading(false);
      }
    };
    loadDetail();

    return () => {
      active = false;
    };
  }, [kind, selectedId]);

  const selectKind = (nextKind) => {
    if (kind === nextKind) return;
    setKind(nextKind);
    setPage(1);
    setSelectedId('');
    setDetail(null);
    setDetailLoading(false);
    setDetailError('');
  };

  const selectPage = (nextPage) => {
    setPage(nextPage);
    setSelectedId('');
    setDetail(null);
    setDetailLoading(false);
    setDetailError('');
  };

  const selectRecord = (id) => {
    const nextId = selectedId === id ? '' : id;
    setSelectedId(nextId);
    setDetail(null);
    setDetailLoading(Boolean(nextId));
    setDetailError('');
  };

  const isAnalysis = kind === 'analyses';

  return (
    <div className="mx-auto max-w-1440px space-y-5 px-4 py-6 sm:px-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="accent-soft-bg accent-text flex h-11 w-11 items-center justify-center rounded-xl">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">Administrator dashboard</h2>
              <p className="mt-1 text-xs text-slate-500">Review account-owned resume analyses and interview sessions.</p>
            </div>
          </div>
          <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
            Sensitive user data
          </span>
        </div>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex rounded-xl border border-slate-200 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => selectKind('analyses')}
              aria-pressed={isAnalysis}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${
                isAnalysis ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Resume analyses
            </button>
            <button
              type="button"
              onClick={() => selectKind('interviews')}
              aria-pressed={!isAnalysis}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${
                !isAnalysis ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageSquareText className="h-3.5 w-3.5" />
              Interview sessions
            </button>
          </div>

          <label className="relative block w-full sm:max-w-sm">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
                setSelectedId('');
                setDetail(null);
                setDetailLoading(false);
                setDetailError('');
              }}
              maxLength={100}
              placeholder="Search user, email, filename, or role"
              aria-label="Search all user history"
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-[var(--accent-500)]"
            />
          </label>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <h3 className="text-sm font-semibold text-slate-900">
            {isAnalysis ? 'Resume analysis history' : 'Interview session history'}
          </h3>
          <span className="text-xs text-slate-500">{result.total} records</span>
        </div>

        {error && <p role="alert" className="m-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
            <Loader2 className="accent-text h-4 w-4 animate-spin" />
            Loading history…
          </div>
        ) : !error && result.items.length === 0 ? (
          <p className="p-10 text-center text-sm text-slate-500">No matching records found.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {result.items.map((item) => {
              const isSelected = selectedId === item._id;
              return (
                <button
                  type="button"
                  key={item._id}
                  onClick={() => selectRecord(item._id)}
                  aria-expanded={isSelected}
                  className={`flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left transition ${
                    isSelected ? 'accent-soft-bg' : 'hover:bg-slate-50'
                  }`}
                >
                  <span className="flex min-w-0 items-start gap-3">
                    <UserRound className="accent-text mt-0.5 h-4 w-4 shrink-0" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-slate-900">
                        {ownerName(item)} <span className="font-normal text-slate-500">· {ownerEmail(item)}</span>
                      </span>
                      <span className="mt-1 block truncate text-xs text-slate-600">
                        {isAnalysis ? item.fileName : `${item.fileName} · ${item.jobRole}`}
                        {isAnalysis && item.jobTitle ? ` · ${item.jobTitle}` : ''}
                      </span>
                    </span>
                  </span>
                  <span className="flex items-center gap-3 text-xs text-slate-500">
                    {isAnalysis
                      ? <span className="font-semibold text-slate-700">ATS {item.atsEvaluation?.overallScore ?? 0}</span>
                      : (
                        <span className="inline-flex items-center gap-2">
                          {item.recording?.available && <Video className="h-3.5 w-3.5 text-emerald-700" />}
                          {Number.isFinite(item.voiceEvaluation?.overallScore) && (
                            <span className="font-semibold text-indigo-700">
                              Voice {item.voiceEvaluation.overallScore}/100
                            </span>
                          )}
                          {item.requestedCount} questions · {item.difficulty}
                        </span>
                      )}
                    <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3">
          <span className="text-xs text-slate-500">
            {result.pages ? `Page ${page} of ${result.pages}` : 'No pages'}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => selectPage(page - 1)}
              disabled={loading || page <= 1}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => selectPage(page + 1)}
              disabled={loading || page >= result.pages}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {selectedId && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">Record details</h3>
            <button
              type="button"
              onClick={() => selectRecord(selectedId)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-white"
            >
              <X className="h-3.5 w-3.5" />
              Close
            </button>
          </div>
          {detailError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{detailError}</p>}
          {detailLoading ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
              <Loader2 className="accent-text h-4 w-4 animate-spin" />
              Loading record…
            </div>
          ) : detail && (
            <>
              <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
                <span className="font-semibold text-slate-900">{ownerName(detail)}</span>
                <span className="ml-2 text-slate-500">{ownerEmail(detail)}</span>
              </div>
              {isAnalysis ? (
                <AnalysisDashboard analysis={detail} />
              ) : (
                <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-5">
                  <div>
                    <h4 className="text-lg font-bold text-slate-900">{detail.jobRole}</h4>
                    <p className="mt-1 text-xs text-slate-500">
                      {detail.fileName} · {detail.difficulty} · {new Date(detail.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <InterviewDetails session={detail} />
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
