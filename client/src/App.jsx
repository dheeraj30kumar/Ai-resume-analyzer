import { useEffect, useState, useCallback } from 'react';
import {
  FileSearch,
  Settings,
  Database,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  MessageSquareText,
  Briefcase,
  Video,
  ShieldCheck,
  Sun,
  Moon,
  UserRound,
  LogOut,
  Loader2,
} from 'lucide-react';
import {
  fetchHealth,
  analyzeResume,
  fetchHistory,
  fetchHistoryItem,
  deleteHistoryItem,
} from './api/resumeApi';
import { fetchCurrentUser, logout as logoutAccount } from './api/authApi';
import { UploadPanel } from './components/UploadPanel';
import { AnalysisDashboard } from './components/AnalysisDashboard';
import { HistorySidebar } from './components/HistorySidebar';
import { SettingsModal } from './components/SettingsModal';
import { InterviewGenerator } from './components/InterviewGenerator';
import { VoiceInterviewSetup } from './components/VoiceInterviewSetup';
import { AuthScreen } from './components/AuthScreen';
import { AccountModal } from './components/AccountModal';
import { AdminDashboard } from './components/AdminDashboard';
import { JobRecommendations } from './components/JobRecommendations';

export default function App() {
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem('theme');
    if (saved) return saved === 'dark';
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });
  const [accentTheme, setAccentTheme] = useState(() => {
    const saved = localStorage.getItem('accentTheme');
    return !saved || saved === 'green' ? 'deep-peach' : saved;
  });
  const [activeMode, setActiveMode] = useState('analyzer');
  const [health, setHealth] = useState(null);
  const [authUser, setAuthUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [authLinkFlow, setAuthLinkFlow] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.has('reset');
  });
  const [accountOpen, setAccountOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState({
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    apiKey: '',
    enableRag: true,
  });

  const [file, setFile] = useState(null);
  const [jobTitle, setJobTitle] = useState('');
  const [jobDescription, setJobDescription] = useState('');

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStep, setAnalysisStep] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [currentAnalysis, setCurrentAnalysis] = useState(null);

  const [historyItems, setHistoryItems] = useState([]);
  const [historySearch, setHistorySearch] = useState('');
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', accentTheme);
    localStorage.setItem('accentTheme', accentTheme);
  }, [accentTheme]);

  useEffect(() => {
    let cancelled = false;
    fetchCurrentUser()
      .then(({ user }) => {
        if (!cancelled) setAuthUser(user);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.status !== 401) {
          setAuthError(
            err.status === 404
              ? 'The running backend does not include the account API yet. Rebuild or restart the backend, then refresh this page.'
              : err.message
          );
        }
      })
      .finally(() => {
        if (!cancelled) setAuthLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handleExpiredSession = () => {
      setAuthUser(null);
      setAuthError('Your session expired. Please log in again.');
      setCurrentAnalysis(null);
      setHistoryItems([]);
      setHistorySearch('');
    };
    window.addEventListener('resumeiq:auth-expired', handleExpiredSession);
    return () => window.removeEventListener('resumeiq:auth-expired', handleExpiredSession);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const healthData = await fetchHealth();
        if (cancelled) return;
        setHealth(healthData);
        setSettings((prev) => {
          if (prev.apiKey) return prev;
          const defaultProv = healthData?.providers?.defaultProvider || 'gemini';
          return {
            ...prev,
            provider: defaultProv,
            model:
              defaultProv === 'openai'
                ? healthData?.providers?.openaiModel || 'gpt-4o-mini'
                : healthData?.providers?.geminiModel || 'gemini-3.8-flash',
          };
        });

      } catch {
        if (!cancelled) setHealth(null);
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshHistory = useCallback(
    async (query = historySearch) => {
      if (!authUser || !health?.db?.connected) return;
      setHistoryLoading(true);
      setHistoryError('');
      try {
        const hist = await fetchHistory(query);
        setHistoryItems(hist.items || []);
      } catch (err) {
        setHistoryError(err.message);
      } finally {
        setHistoryLoading(false);
      }
    },
    [authUser, health?.db?.connected, historySearch]
  );

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', accentTheme);
    localStorage.setItem('accentTheme', accentTheme);
  }, [accentTheme]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (authUser && health?.db?.connected) {
        refreshHistory(historySearch);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [historySearch, authUser, health?.db?.connected, refreshHistory]);

  const handleAnalyze = async () => {
    if (!file || jobDescription.trim().length < 20) return;

    setError('');
    setNotice('');
    setIsAnalyzing(true);
    setAnalysisStep('Extracting PDF text & computing RAG embeddings...');

    const progressTimer = setTimeout(() => {
      setAnalysisStep('Running LLM ATS audit, skill extraction & JD gap analysis...');
    }, 1800);

    try {
      const result = await analyzeResume({
        file,
        jobTitle,
        jobDescription,
        provider: settings.provider,
        model: settings.model,
        apiKey: settings.apiKey,
        enableRag: settings.enableRag,
      });

      setCurrentAnalysis(result.analysis);
      if (result.dbWarning) {
        setNotice(result.dbWarning);
      } else if (result.savedToDb) {
        setNotice('Analysis complete and saved to MongoDB history.');
        await refreshHistory(historySearch);
      }
    } catch (err) {
      setError(err.message || 'Analysis failed.');
    } finally {
      clearTimeout(progressTimer);
      setIsAnalyzing(false);
      setAnalysisStep('');
    }
  };

  const handleSelectHistory = async (id) => {
    setError('');
    setNotice('');
    try {
      const res = await fetchHistoryItem(id);
      if (res.analysis) {
        setCurrentAnalysis(res.analysis);
      }
    } catch (err) {
      setError(err.message || 'Failed to load history item.');
    }
  };

  const handleDeleteHistory = async (id) => {
    try {
      await deleteHistoryItem(id);
      setHistoryItems((prev) => prev.filter((item) => item._id !== id));
      if (currentAnalysis?._id === id) {
        setCurrentAnalysis(null);
      }
    } catch (err) {
      setError(err.message || 'Failed to delete history item.');
    }
  };

  const handleAuthenticated = useCallback((user) => {
    setAuthUser(user);
    setAuthLinkFlow(false);
    setAuthError('');
    setHistoryError('');
    setError('');
  }, []);

  const clearAccountState = () => {
    setAuthUser(null);
    setActiveMode('analyzer');
    setCurrentAnalysis(null);
    setHistoryItems([]);
    setHistorySearch('');
    setFile(null);
    setJobTitle('');
    setJobDescription('');
    setSettings((current) => ({ ...current, apiKey: '' }));
    setAccountOpen(false);
  };

  const handleLogout = async () => {
    setError('');
    try {
      await logoutAccount();
    } catch (err) {
      if (err.status !== 401) setAuthError(err.message || 'Could not complete logout.');
    } finally {
      clearAccountState();
    }
  };

  const dbConnected = Boolean(health?.db?.connected);
  const apiReady =
    Boolean(settings.apiKey.trim()) ||
    (settings.provider === 'gemini'
      ? Boolean(health?.providers?.geminiConfigured)
      : Boolean(health?.providers?.openaiConfigured));

  if (authLoading) {
    return (
      <div className="app-ambient-bg flex min-h-screen items-center justify-center bg-slate-50 text-slate-700 dark:bg-slate-950 dark:text-slate-200">
        <Loader2 className="accent-text mr-2 h-5 w-5 animate-spin" />
        Checking your account…
      </div>
    );
  }

  if (!authUser || authLinkFlow) {
    return (
      <div className="app-ambient-bg min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <AuthScreen health={health} initialError={authError} onAuthenticated={handleAuthenticated} />
      </div>
    );
  }

  return (
    <div className="app-ambient-bg min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/80 backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-900/80">
        <div className="mx-auto flex max-w-1440px flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="accent-bg flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-sm">
              <FileSearch className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-slate-100">
                ResumeIQ
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                AI Resume Analyzer • ATS Evaluation • JD Gap & RAG Insights
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setActiveMode('analyzer')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  activeMode === 'analyzer'
                    ? 'bg-white text-indigo-600 shadow-2xs dark:bg-slate-900 dark:text-indigo-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <FileSearch className="h-3.5 w-3.5" />
                ATS Analyzer
              </button>
              <button
                type="button"
                onClick={() => setActiveMode('interview')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  activeMode === 'interview'
                    ? 'bg-white text-indigo-600 shadow-2xs dark:bg-slate-900 dark:text-indigo-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <MessageSquareText className="h-3.5 w-3.5" />
                Interview Prep
              </button>
              <button
                type="button"
                onClick={() => setActiveMode('jobs')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  activeMode === 'jobs'
                    ? 'bg-white text-indigo-600 shadow-2xs dark:bg-slate-900 dark:text-indigo-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <Briefcase className="h-3.5 w-3.5" />
                Job Recommendations
              </button>
              <button
                type="button"
                onClick={() => setActiveMode('voice')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  activeMode === 'voice'
                    ? 'bg-white text-indigo-600 shadow-2xs dark:bg-slate-900 dark:text-indigo-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <Video className="h-3.5 w-3.5" />
                Voice Interview
              </button>
              {authUser.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => setActiveMode('admin')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    activeMode === 'admin'
                      ? 'bg-white text-indigo-600 shadow-2xs dark:bg-slate-900 dark:text-indigo-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Admin
                </button>
              )}
            </div>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                dbConnected
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-amber-200 bg-amber-50 text-amber-700'
              }`}
            >
              <Database className="h-3.5 w-3.5" />
              {dbConnected ? 'MongoDB Connected' : 'MongoDB Offline'}
            </span>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                apiReady
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                  : 'border-rose-200 bg-rose-50 text-rose-700'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {settings.provider.toUpperCase()} • {apiReady ? 'Ready' : 'Key Needed'}
            </span>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label="Toggle dark mode"
              className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white p-1.5 text-slate-700 shadow-2xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Settings className="h-3.5 w-3.5" />
              AI Settings
            </button>
            <button
              type="button"
              onClick={() => setAccountOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <UserRound className="h-3.5 w-3.5" />
              {authUser.name}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              title="Log out"
              aria-label="Log out"
              className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white p-1.5 text-slate-600 shadow-2xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Grid */}
      {activeMode === 'admin' ? (
        <AdminDashboard />
      ) : activeMode === 'interview' ? (
        <main className="mx-auto max-w-1440px px-4 py-6 sm:px-6">
          <InterviewGenerator settings={settings} currentAnalysis={currentAnalysis} />
        </main>
      ) : activeMode === 'voice' ? (
        <main className="mx-auto max-w-1440px px-4 py-6 sm:px-6">
          <VoiceInterviewSetup settings={settings} dbConnected={dbConnected} />
        </main>
      ) : activeMode === 'jobs' ? (
        <main className="mx-auto max-w-1440px px-4 py-6 sm:px-6">
          <JobRecommendations settings={settings} />
        </main>
      ) : (
        <main className="mx-auto grid max-w-1440px gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12">
        {/* Left/Main Column */}
        <div className="space-y-6 lg:col-span-9">
          {error && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{error}</span>
              </div>
              {file && jobDescription.trim().length >= 20 && !isAnalyzing && (
                <button
                  type="button"
                  onClick={handleAnalyze}
                  className="rounded-lg border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  Retry Analysis
                </button>
              )}
            </div>
          )}

          {notice && (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>{notice}</span>
            </div>
          )}

          <UploadPanel
            file={file}
            onFileChange={setFile}
            jobTitle={jobTitle}
            onJobTitleChange={setJobTitle}
            jobDescription={jobDescription}
            onJobDescriptionChange={setJobDescription}
            onAnalyze={handleAnalyze}
            isAnalyzing={isAnalyzing}
            analysisStep={analysisStep}
          />

          {currentAnalysis ? (
            <AnalysisDashboard analysis={currentAnalysis} />
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-10 text-center dark:border-slate-700 dark:bg-slate-900/60">
              <Sparkles className="mx-auto h-9 w-9 text-indigo-400" />
              <h3 className="mt-3 text-base font-semibold text-slate-800 dark:text-slate-100">
                Upload a PDF resume & paste a job description to begin
              </h3>
              <p className="mx-auto mt-1.5 max-w-xl text-sm text-slate-500 dark:text-slate-400">
                ResumeIQ extracts text with pdf-parse, matches resume chunks against job
                requirements via RAG embeddings, evaluates ATS readiness, identifies missing skills,
                and saves full reports to MongoDB.
              </p>
            </div>
          )}
        </div>

        {/* Right Column: MongoDB History Sidebar */}
        <div className="lg:col-span-3">
          <div className="lg:sticky lg:top-20 lg:h-[calc(100vh-6.5rem)]">
            <HistorySidebar
              items={historyItems}
              selectedId={currentAnalysis?._id}
              searchQuery={historySearch}
              onSearchChange={setHistorySearch}
              onSelect={handleSelectHistory}
              onDelete={handleDeleteHistory}
              onRefresh={() => refreshHistory(historySearch)}
              isLoading={historyLoading}
              dbConnected={dbConnected}
              error={historyError}
            />
          </div>
        </div>
      </main>
      )}

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onChange={setSettings}
        health={health}
        accentTheme={accentTheme}
        onAccentThemeChange={setAccentTheme}
      />
      <AccountModal
        isOpen={accountOpen}
        user={authUser}
        onClose={() => setAccountOpen(false)}
        onUserUpdated={setAuthUser}
        onAccountDeleted={clearAccountState}
      />
    </div>
  );
}
