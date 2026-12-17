import { useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Lightbulb,
  Wrench,
  Users,
  Layers,
  Sparkles,
  FileText,
  Copy,
  Check,
  Award,
  Target,
} from 'lucide-react';
import { ScoreGauge, ScoreBar } from './ScoreGauge';
import { getScoreColor } from '../utils/scoreColors';

const PRIORITY_STYLES = {
  high: 'bg-rose-50 text-rose-700 border-rose-200',
  medium: 'bg-amber-50 text-amber-700 border-amber-200',
  low: 'bg-sky-50 text-sky-700 border-sky-200',
};

const RAG_STATUS_STYLES = {
  strong: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  partial: 'bg-amber-50 text-amber-700 border-amber-200',
  weak: 'bg-rose-50 text-rose-700 border-rose-200',
};

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure in restricted contexts
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
    >
      {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
      {copied ? 'Copied' : 'Copy Rewrite'}
    </button>
  );
}

export function AnalysisDashboard({ analysis }) {
  const [activeTab, setActiveTab] = useState('ats');

  if (!analysis) return null;

  const {
    fileName,
    jobTitle,
    detectedRole,
    candidateSummary,
    provider,
    modelUsed,
    skills = {},
    atsEvaluation = {},
    jdComparison = {},
    improvements = [],
    ragInsights = {},
    extractedText = '',
    pageCount = 1,
    textWordCount = 0,
    createdAt,
  } = analysis;

  const atsBadge = getScoreColor(atsEvaluation.overallScore || 0);

  const tabs = [
    { id: 'ats', label: 'ATS Evaluation', icon: Award },
    { id: 'skills', label: 'Skills & JD Match', icon: Target },
    { id: 'improvements', label: `Suggestions (${improvements.length})`, icon: Lightbulb },
    { id: 'rag', label: 'RAG & Extracted Text', icon: Sparkles },
  ];

  return (
    <div className="space-y-6">
      {/* Executive Header Summary */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-slate-900">{detectedRole || fileName}</h2>
              <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${atsBadge.badge}`}>
                {atsEvaluation.verdict || 'Evaluated'}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Resume: <span className="font-medium text-slate-800">{fileName}</span> • Target:{' '}
              <span className="font-medium text-slate-800">{jobTitle}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
              {provider?.toUpperCase()} ({modelUsed})
            </span>
            {createdAt && (
              <span>{new Date(createdAt).toLocaleString()}</span>
            )}
          </div>
        </div>

        {candidateSummary && (
          <p className="mt-4 text-sm leading-relaxed text-slate-700">{candidateSummary}</p>
        )}

        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <ScoreGauge
            score={atsEvaluation.overallScore}
            label="ATS Score"
            subtitle={atsEvaluation.verdict || 'Overall ATS readiness'}
          />
          <ScoreGauge
            score={jdComparison.matchPercentage}
            label="JD Match"
            subtitle={`${(jdComparison.matchedSkills || []).length} matched • ${(jdComparison.missingSkills || []).length} missing`}
          />
          <ScoreGauge
            score={ragInsights.enabled ? ragInsights.averageSimilarity : 0}
            label="RAG Semantic Fit"
            subtitle={
              ragInsights.enabled
                ? `${ragInsights.method === 'vector-embeddings' ? 'Neural Embeddings' : 'Lexical TF-IDF'} (${ragInsights.resumeChunksCount} chunks)`
                : 'RAG disabled'
            }
          />
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-t-xl px-4 py-2.5 text-sm font-medium transition ${
                active
                  ? 'border border-b-0 border-slate-200 bg-white text-indigo-600 shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: ATS Evaluation */}
      {activeTab === 'ats' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
            <h3 className="text-base font-semibold text-slate-900">ATS Score Breakdown</h3>
            <div className="space-y-4">
              <ScoreBar label="Formatting & Parsability" score={atsEvaluation.formattingScore} />
              <ScoreBar label="Keyword Optimization" score={atsEvaluation.keywordMatchScore} />
              <ScoreBar label="Quantified Impact" score={atsEvaluation.impactScore} />
              <ScoreBar label="Experience Relevance" score={atsEvaluation.experienceRelevanceScore} />
            </div>

            <div className="border-t border-slate-100 pt-4">
              <h4 className="mb-3 text-sm font-semibold text-slate-800">Section Completeness</h4>
              <div className="space-y-2.5">
                {(atsEvaluation.sectionCompleteness || []).map((sec, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-2.5"
                  >
                    {sec.present ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                    )}
                    <div>
                      <p className="text-xs font-semibold text-slate-800">{sec.section}</p>
                      {sec.feedback && <p className="mt-0.5 text-xs text-slate-600">{sec.feedback}</p>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-5 lg:col-span-7">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5">
              <h3 className="flex items-center gap-2 text-base font-semibold text-emerald-900">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                ATS Strengths
              </h3>
              <ul className="mt-3 space-y-2">
                {(atsEvaluation.strengths || []).map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-sm text-slate-700">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-5">
              <h3 className="flex items-center gap-2 text-base font-semibold text-rose-900">
                <AlertTriangle className="h-5 w-5 text-rose-600" />
                ATS Red Flags & Risks
              </h3>
              {(atsEvaluation.redFlags || []).length > 0 ? (
                <ul className="mt-3 space-y-2">
                  {atsEvaluation.redFlags.map((flag, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-sm text-slate-700">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
                      <span>{flag}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-slate-600">No major ATS parsing red flags detected.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Skills & JD Comparison */}
      {activeTab === 'skills' && (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Wrench className="h-4 w-4 text-indigo-600" />
                Technical Skills ({(skills.technical || []).length})
              </h3>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {(skills.technical || []).map((s, i) => (
                  <span
                    key={i}
                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700"
                  >
                    {s}
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Layers className="h-4 w-4 text-violet-600" />
                Tools & Platforms ({(skills.toolsAndPlatforms || []).length})
              </h3>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {(skills.toolsAndPlatforms || []).length > 0 ? (
                  skills.toolsAndPlatforms.map((s, i) => (
                    <span
                      key={i}
                      className="rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-xs font-medium text-violet-700"
                    >
                      {s}
                    </span>
                  ))
                ) : (
                  <p className="text-xs text-slate-500">No specific tools listed separately.</p>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Users className="h-4 w-4 text-teal-600" />
                Non-Technical Skills ({(skills.nonTechnical || []).length})
              </h3>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {(skills.nonTechnical || []).map((s, i) => (
                  <span
                    key={i}
                    className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-700"
                  >
                    {s}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
              <h3 className="text-base font-semibold text-slate-900">Job Description Alignment</h3>
              {jdComparison.alignmentSummary && (
                <p className="mt-2 text-sm leading-relaxed text-slate-700">
                  {jdComparison.alignmentSummary}
                </p>
              )}
              {jdComparison.experienceGap && (
                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Experience & Seniority Fit
                  </p>
                  <p className="mt-1 text-sm text-slate-700">{jdComparison.experienceGap}</p>
                </div>
              )}

              <div className="mt-4">
                <h4 className="text-sm font-semibold text-emerald-800">
                  Matched Skills ({(jdComparison.matchedSkills || []).length})
                </h4>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(jdComparison.matchedSkills || []).map((skill, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
              <h3 className="text-base font-semibold text-slate-900">
                Missing / Weakly Evidenced Skills ({(jdComparison.missingSkills || []).length})
              </h3>
              {(jdComparison.missingSkills || []).length > 0 ? (
                <div className="mt-3 space-y-3">
                  {jdComparison.missingSkills.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">{item.skill}</span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase ${
                            PRIORITY_STYLES[item.priority] || PRIORITY_STYLES.medium
                          }`}
                        >
                          {item.priority} priority
                        </span>
                      </div>
                      {item.reason && (
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{item.reason}</p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-sm text-emerald-700">
                  Great coverage! No critical missing skills detected against this job description.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Improvement Suggestions */}
      {activeTab === 'improvements' && (
        <div className="space-y-4">
          {improvements.map((imp, idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                    {imp.category}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                      PRIORITY_STYLES[imp.priority] || PRIORITY_STYLES.medium
                    }`}
                  >
                    {imp.priority} priority
                  </span>
                </div>
                {imp.exampleRewrite && <CopyButton text={imp.exampleRewrite} />}
              </div>

              {imp.currentIssue && (
                <p className="mt-3 text-xs font-medium text-rose-700">
                  Issue: <span className="font-normal text-slate-700">{imp.currentIssue}</span>
                </p>
              )}

              <p className="mt-2 text-sm font-medium text-slate-900">{imp.suggestion}</p>

              {imp.exampleRewrite && (
                <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                    Suggested Example Rewrite
                  </p>
                  <p className="mt-1 text-sm text-slate-800">{imp.exampleRewrite}</p>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Tab 4: RAG Semantic Evidence & Extracted Text */}
      {activeTab === 'rag' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                  <Sparkles className="h-4 w-4 text-indigo-600" />
                  RAG Semantic Evidence Matches
                </h3>
                <p className="text-xs text-slate-500">
                  Method: {ragInsights.method || 'disabled'} • Model: {ragInsights.embeddingModel || 'n/a'}
                </p>
              </div>
              {ragInsights.enabled && (
                <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                  Avg Similarity: {ragInsights.averageSimilarity}%
                </span>
              )}
            </div>

            {ragInsights.enabled && (ragInsights.chunkMatches || []).length > 0 ? (
              <div className="mt-4 space-y-3">
                {ragInsights.chunkMatches.map((match, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900">{match.requirement}</p>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                          RAG_STATUS_STYLES[match.status] || RAG_STATUS_STYLES.weak
                        }`}
                      >
                        {match.similarityScore}% • {match.status}
                      </span>
                    </div>
                    <p className="mt-2 rounded-lg border border-slate-200/80 bg-white p-2.5 text-xs leading-relaxed text-slate-600">
                      <span className="font-semibold text-slate-700">Closest Resume Chunk: </span>
                      {match.matchedResumeChunk}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-4 text-sm text-slate-500">
                RAG semantic matching was disabled or no requirement chunks were extracted.
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <FileText className="h-4 w-4 text-slate-600" />
                Extracted Resume Text
              </h3>
              <span className="text-xs text-slate-500">
                {pageCount} pg • {textWordCount} words
              </span>
            </div>
            <pre className="mt-3 max-h-[540px] overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-slate-700">
              {extractedText}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
