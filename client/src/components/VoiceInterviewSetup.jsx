import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  FileText,
  Loader2,
  Mic,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import { generateInterviewQuestions } from '../api/interviewApi';
import { VoiceInterview } from './VoiceInterview';

const VOICE_CATEGORIES = [
  'Technical',
  'Project-Based',
  'Experience-Based',
  'HR',
  'Problem-Solving',
  'Role-Specific',
];

const FLOW_STEPS = [
  'Upload your resume',
  'AI reviews your profile',
  'Prepare 10 mixed questions',
  'Speak and answer',
  'Get your results',
];

export function VoiceInterviewSetup({ settings, dbConnected }) {
  const fileInputRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const [file, setFile] = useState(null);
  const [jobRole, setJobRole] = useState('');
  const [isPreparing, setIsPreparing] = useState(false);
  const [error, setError] = useState('');
  const [session, setSession] = useState(null);
  const [mediaStream, setMediaStream] = useState(null);
  const [recordingConsent, setRecordingConsent] = useState(false);

  useEffect(() => () => {
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const selectResume = (selectedFile) => {
    if (!selectedFile) return;
    if (!/\.(pdf|docx)$/i.test(selectedFile.name)) {
      setError('Choose a PDF or DOCX resume.');
      return;
    }
    if (selectedFile.size > 10 * 1024 * 1024) {
      setError('Resume files must be 10 MB or smaller.');
      return;
    }
    setError('');
    setFile(selectedFile);
  };

  const startInterview = async () => {
    if (!recordingConsent) {
      setError('Consent to the required audio/video recording before continuing.');
      return;
    }
    if (!dbConnected) {
      setError('A database connection is required to save this interview recording.');
      return;
    }
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setError('Camera and microphone access requires a secure page (HTTPS or localhost).');
      return;
    }
    if (!(window.SpeechRecognition || window.webkitSpeechRecognition)) {
      setError('Speech transcription is required. Please use a supported browser such as Chrome or Edge.');
      return;
    }
    if (!file) {
      setError('Upload your PDF or DOCX resume to continue.');
      return;
    }
    if (jobRole.trim().length < 2) {
      setError('Enter the job role you are preparing for.');
      return;
    }

    setError('');
    setIsPreparing(true);
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
        video: {
          facingMode: 'user',
          width: { ideal: 320, max: 320 },
          height: { ideal: 240, max: 240 },
          frameRate: { ideal: 15, max: 15 },
        },
      });
      if (!stream.getAudioTracks().some((track) => track.readyState === 'live')) {
        throw new Error('A working microphone is required for the interview.');
      }
      if (!stream.getVideoTracks().some((track) => track.readyState === 'live')) {
        throw new Error('A working camera is required for the interview.');
      }

      const result = await generateInterviewQuestions({
        file,
        fileName: file.name,
        jobRole: jobRole.trim(),
        categories: VOICE_CATEGORIES,
        difficulty: 'Intermediate',
        count: 10,
        provider: settings.provider,
        model: settings.model,
        apiKey: settings.apiKey,
        recordingConsent: true,
      });

      const questions = result.session?.questions?.slice(0, 10) || [];
      if (!result.savedToDb || !result.session?._id || String(result.session._id).startsWith('temp-')) {
        throw new Error('The interview could not be saved. Check the database connection and try again.');
      }
      if (questions.length !== 10) {
        throw new Error(
          `The AI prepared ${questions.length} of 10 questions. Please try again.`
        );
      }

      mediaStreamRef.current = stream;
      setMediaStream(stream);
      setSession({ ...result.session, questions });
    } catch (requestError) {
      stream?.getTracks().forEach((track) => track.stop());
      setError(requestError.message || 'Could not prepare your voice interview.');
    } finally {
      setIsPreparing(false);
    }
  };

  if (session) {
    return (
      <VoiceInterview
        session={session}
        settings={settings}
        mediaStream={mediaStream}
        onExit={() => {
          mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
          mediaStreamRef.current = null;
          setMediaStream(null);
          setRecordingConsent(false);
          setSession(null);
        }}
      />
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {error && (
        <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <section className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 via-white to-violet-50 p-5 shadow-xs sm:p-7 dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950">
        <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
          Separate practice mode
        </p>
        <h2 className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
          AI Voice Interview
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Complete ten resume-based questions by speaking. Camera and microphone access are required;
          a compressed recording up to 20 MB is saved for 30 days and is available only in administrator history.
        </p>
        <ol className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {FLOW_STEPS.map((step, index) => (
            <li
              key={step}
              className="flex items-center gap-2 rounded-xl border border-white/80 bg-white/80 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                {index + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </section>

      <section className="grid gap-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-7 lg:grid-cols-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label htmlFor="voice-resume" className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Resume (PDF or DOCX)
            </label>
            {file && (
              <button
                type="button"
                onClick={() => setFile(null)}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-rose-600"
              >
                <X className="h-3.5 w-3.5" />
                Clear
              </button>
            )}
          </div>
          <div
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              selectResume(event.dataTransfer.files?.[0]);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`flex min-h-44 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-4 text-center transition ${
              file
                ? 'border-emerald-300 bg-emerald-50/40'
                : 'border-slate-300 bg-slate-50/70 hover:border-indigo-400 hover:bg-indigo-50/30 dark:border-slate-700 dark:bg-slate-800'
            }`}
          >
            <input
              id="voice-resume"
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(event) => selectResume(event.target.files?.[0])}
              className="hidden"
            />
            {file ? (
              <>
                <FileText className="h-7 w-7 text-emerald-600" />
                <p className="mt-2 max-w-full truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {file.name}
                </p>
                <p className="mt-1 text-xs text-slate-500">{(file.size / 1024).toFixed(1)} KB · Click to replace</p>
              </>
            ) : (
              <>
                <UploadCloud className="h-7 w-7 text-indigo-600" />
                <p className="mt-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                  Drop your resume here or <span className="text-indigo-600">browse</span>
                </p>
                <p className="mt-1 text-xs text-slate-500">PDF or DOCX, up to 10 MB</p>
              </>
            )}
          </div>
          <p className="text-xs text-slate-500">
            The AI extracts your skills, projects, education, and experience to personalize questions.
          </p>
        </div>

        <div className="flex flex-col justify-between gap-5">
          <div>
            <label htmlFor="voice-job-role" className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Target job role
            </label>
            <input
              id="voice-job-role"
              type="text"
              value={jobRole}
              onChange={(event) => setJobRole(event.target.value)}
              placeholder="e.g., Software Engineer"
              maxLength={200}
              className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-slate-800">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">Interview setup</p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                10 questions · Technical, HR, project, problem-solving, and behavioral topics
              </p>
              <p className="mt-2 text-xs leading-relaxed text-slate-500">
                Camera and microphone stay on during the interview. Each question has a 90-second limit;
                all answers are evaluated together after the final question.
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-900">
              <div className="flex items-start gap-2 font-semibold">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                Recording and privacy
              </div>
              <p className="mt-1.5">
                By consenting, you agree to one audio/video recording of the full interview. It is
                compressed to reduce file size, stored for 30 days, visible only to authorized
                administrators, and is not used to evaluate your answers.
              </p>
            </div>
            <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={recordingConsent}
                onChange={(event) => setRecordingConsent(event.target.checked)}
                className="mt-0.5 h-4 w-4 accent-indigo-600"
              />
              <span>I have read this notice and consent to the required audio/video recording.</span>
            </label>
            <div className="flex flex-wrap gap-3 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1"><Camera className="h-3.5 w-3.5" /> Camera required</span>
              <span className="inline-flex items-center gap-1"><Mic className="h-3.5 w-3.5" /> Microphone required</span>
              {!dbConnected && <span className="font-semibold text-rose-700">Database unavailable</span>}
            </div>
            <button
              type="button"
              onClick={startInterview}
              disabled={isPreparing || !recordingConsent || !dbConnected}
              className="accent-bg inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-white shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isPreparing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Analyzing resume and preparing questions…
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Analyze resume & continue
                </>
              )}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
