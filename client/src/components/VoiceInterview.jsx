import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock3,
  Loader2,
  Mic,
  MicOff,
  ShieldCheck,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { evaluateInterview, uploadInterviewRecording } from '../api/interviewApi';
import { ScoreGauge } from './ScoreGauge';

const QUESTION_SECONDS = 90;
const MAX_RECORDING_BYTES = 150 * 1024 * 1024;
const EMPTY_QUESTIONS = [];
const FLOW_STEPS = [
  'Upload resume',
  'Analyze profile',
  'Prepare questions',
  'Speak and answer',
  'Review results',
];

function stopSpeechRecognition({
  recognition,
  retryTimerRef,
  userPausedRef,
  resumeAfterStopRef,
  resumeAfterStop,
}) {
  window.clearTimeout(retryTimerRef.current);
  retryTimerRef.current = null;
  userPausedRef.current = !resumeAfterStop;
  resumeAfterStopRef.current = Boolean(resumeAfterStop && recognition);
  if (!recognition) return Promise.resolve();

  return new Promise((resolve) => {
    let settled = false;
    let timeout;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      recognition.removeEventListener('end', finish);
      resolve();
    };
    timeout = window.setTimeout(finish, 1200);
    recognition.addEventListener('end', finish, { once: true });
    try {
      recognition.stop();
    } catch {
      finish();
    }
  });
}

export function VoiceInterview({ session, settings, mediaStream, onExit }) {
  const questions = Array.isArray(session.questions) ? session.questions : EMPTY_QUESTIONS;
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [responses, setResponses] = useState([]);
  const [evaluation, setEvaluation] = useState(null);
  const [isListening, setIsListening] = useState(false);
  const [isInterviewStarted, setIsInterviewStarted] = useState(false);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(QUESTION_SECONDS);
  const [recognitionRestartToken, setRecognitionRestartToken] = useState(0);
  const [recordingSaved, setRecordingSaved] = useState(false);
  const [recordingExpiresAt, setRecordingExpiresAt] = useState(null);
  const [error, setError] = useState('');
  const answerRef = useRef('');
  const responsesRef = useRef([]);
  const recognitionRef = useRef(null);
  const recognitionRetryTimerRef = useRef(null);
  const recognitionRetryCountRef = useRef(0);
  const recognitionAutoRestartRef = useRef(true);
  const userPausedRecognitionRef = useRef(false);
  const resumeRecognitionAfterStopRef = useRef(false);
  const recorderRef = useRef(null);
  const recordingChunksRef = useRef([]);
  const recordingBlobRef = useRef(null);
  const recordingUploadedRef = useRef(false);
  const recordingAbortedRef = useRef(false);
  const finishingRef = useRef(false);
  const advancingRef = useRef(false);
  const timeoutHandledRef = useRef(false);
  const videoRef = useRef(null);
  const currentQuestion = questions[questionIndex];
  const isLastQuestion = questionIndex === questions.length - 1;
  const Recognition =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;
  const resumeProfile = session.resumeProfile || {};
  const profileSections = [
    { title: 'Skills', items: resumeProfile.detectedSkills },
    { title: 'Experience', items: resumeProfile.experience },
    { title: 'Projects', items: resumeProfile.projects },
    { title: 'Education', items: resumeProfile.education },
  ];

  useEffect(() => {
    if (videoRef.current && mediaStream) videoRef.current.srcObject = mediaStream;
  }, [mediaStream]);

  useEffect(() => {
    const videoTrack = mediaStream?.getVideoTracks()[0];
    if (!videoTrack) return undefined;
    const onCameraEnded = () => {
      if (finishingRef.current || isComplete) return;
      recordingAbortedRef.current = true;
      setError('The camera disconnected. This interview cannot continue; restart with a working camera.');
      setIsInterviewStarted(false);
      userPausedRecognitionRef.current = true;
      resumeRecognitionAfterStopRef.current = false;
      window.clearTimeout(recognitionRetryTimerRef.current);
      recognitionRef.current?.abort();
      recognitionRef.current = null;
      setIsListening(false);
      if (recorderRef.current?.state !== 'inactive') recorderRef.current?.stop();
      recorderRef.current = null;
      recordingChunksRef.current = [];
      recordingBlobRef.current = null;
    };
    videoTrack.addEventListener('ended', onCameraEnded);
    return () => videoTrack.removeEventListener('ended', onCameraEnded);
  }, [isComplete, mediaStream]);

  const startListening = useCallback((resetRetries = true) => {
    if (!Recognition || !isInterviewStarted || isEvaluating || isComplete) return;
    if (recognitionRef.current) return;

    window.clearTimeout(recognitionRetryTimerRef.current);
    recognitionRetryTimerRef.current = null;
    if (resetRetries) {
      recognitionRetryCountRef.current = 0;
      recognitionAutoRestartRef.current = true;
    }
    userPausedRecognitionRef.current = false;
    setError('');
    const transcriptPrefix = answerRef.current.trim();
    const recognition = new Recognition();
    recognition.lang = 'en-US';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      const newTranscript = Array.from(event.results)
        .map((result) => result[0]?.transcript || '')
        .join(' ')
        .trim();
      const transcript = [transcriptPrefix, newTranscript].filter(Boolean).join(' ').trim();
      answerRef.current = transcript;
      setAnswer(transcript);
      recognitionRetryCountRef.current = 0;
    };
    recognition.onerror = (event) => {
      setIsListening(false);
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        recognitionAutoRestartRef.current = false;
        userPausedRecognitionRef.current = true;
        setError('Microphone access was denied. Allow microphone access to continue speaking.');
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setError(`Speech recognition failed: ${event.error}. You can restart the microphone.`);
      }
    };
    recognition.onend = () => {
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
        setIsListening(false);
        const resumeAfterQuestionChange = resumeRecognitionAfterStopRef.current;
        resumeRecognitionAfterStopRef.current = false;
        const shouldRestart =
          resumeAfterQuestionChange ||
          (!userPausedRecognitionRef.current &&
            recognitionAutoRestartRef.current);
        if (shouldRestart) {
          if (!resumeAfterQuestionChange) recognitionRetryCountRef.current += 1;
          const retryDelay = Math.min(250 * (2 ** recognitionRetryCountRef.current), 4000);
          recognitionRetryTimerRef.current = window.setTimeout(() => {
            recognitionRetryTimerRef.current = null;
            if (!userPausedRecognitionRef.current) {
              setRecognitionRestartToken((token) => token + 1);
            }
          }, retryDelay);
        }
      }
    };

    try {
      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
    } catch (recognitionError) {
      recognitionRef.current = null;
      setIsListening(false);
      setError(recognitionError.message || 'Could not start speech recognition.');
    }
  }, [Recognition, isComplete, isEvaluating, isInterviewStarted]);
  const stopListening = useCallback((resumeAfterStop = false) => {
    setIsListening(false);
    return stopSpeechRecognition({
      recognition: recognitionRef.current,
      retryTimerRef: recognitionRetryTimerRef,
      userPausedRef: userPausedRecognitionRef,
      resumeAfterStopRef: resumeRecognitionAfterStopRef,
      resumeAfterStop,
    });
  }, []);

  useEffect(() => {
    const speech = window.speechSynthesis;
    speech?.cancel();
    if (!isInterviewStarted || !currentQuestion || isComplete || isEvaluating) return undefined;

    const utterance = new SpeechSynthesisUtterance(currentQuestion.question);
    utterance.lang = 'en-US';
    speech?.speak(utterance);
    return () => {
      speech?.cancel();
    };
  }, [currentQuestion, isComplete, isEvaluating, isInterviewStarted, questionIndex]);

  useEffect(() => {
    if (
      !isInterviewStarted ||
      isComplete ||
      isEvaluating ||
      userPausedRecognitionRef.current
    ) return;
    startListening(false);
  }, [isComplete, isEvaluating, isInterviewStarted, questionIndex, recognitionRestartToken, startListening]);

  useEffect(() => {
    advancingRef.current = false;
    timeoutHandledRef.current = false;
    recognitionRetryCountRef.current = 0;
    recognitionAutoRestartRef.current = true;
  }, [questionIndex]);

  useEffect(() => {
    if (!isInterviewStarted || isEvaluating || isComplete) return undefined;
    const timer = window.setInterval(() => {
      if (advancingRef.current) return;
      setRemainingSeconds((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isComplete, isEvaluating, isInterviewStarted, questionIndex]);

  const finishInterview = useCallback(async (finalResponses) => {
    if (finishingRef.current) return;
    if (!finalResponses.some((response) => String(response || '').trim())) {
      setError('No spoken answers were transcribed. Resume the microphone, speak an answer, and try again.');
      return;
    }
    finishingRef.current = true;
    setIsEvaluating(true);
    setError('');

    try {
      await stopListening();
      if (!recordingUploadedRef.current) {
        let recording = recordingBlobRef.current;
        const recorder = recorderRef.current;
        if (!recording && recorder && recorder.state !== 'inactive') {
          recording = await new Promise((resolve, reject) => {
            recorder.addEventListener('stop', () => {
              if (recordingAbortedRef.current) {
                reject(new Error('The recording stopped unexpectedly. Please restart the interview.'));
                return;
              }
              const mimeType = (recorder.mimeType || 'video/webm').split(';')[0];
              const blob = new Blob(recordingChunksRef.current, { type: mimeType });
              recordingBlobRef.current = blob;
              resolve(blob);
            }, { once: true });
            recorder.addEventListener('error', () => {
              reject(new Error('The browser could not finish the interview recording.'));
            }, { once: true });
            recorder.stop();
          });
        }
        recorderRef.current = null;
        if (!recording || recording.size === 0) {
          throw new Error('The interview recording is empty. Restart the interview to try again.');
        }
        if (recording.size > MAX_RECORDING_BYTES) {
          throw new Error('The interview recording exceeds the 150 MB limit and could not be saved.');
        }
        const recordingResult = await uploadInterviewRecording({
          sessionId: session._id,
          recording,
        });
        recordingUploadedRef.current = true;
        setRecordingSaved(true);
        setRecordingExpiresAt(recordingResult.expiresAt);
        mediaStream?.getTracks().forEach((track) => track.stop());
      }

      const result = await evaluateInterview({
        sessionId: session._id,
        jobRole: session.jobRole,
        questions: questions.map((question, index) => ({
          id: question.id,
          question: question.question,
          category: question.category,
          expectedAnswerPoints: question.expectedAnswerPoints,
          answer: finalResponses[index] || '',
        })),
        provider: settings.provider,
        model: settings.model,
        apiKey: settings.apiKey,
      });
      responsesRef.current = finalResponses;
      setResponses(finalResponses);
      setEvaluation(result);
      setIsComplete(true);
      mediaStream?.getTracks().forEach((track) => track.stop());
    } catch (finishError) {
      setError(finishError.message || 'Could not finish the interview. Retry to save the recording and results.');
    } finally {
      finishingRef.current = false;
      setIsEvaluating(false);
    }
  }, [mediaStream, questions, session, settings, stopListening]);
  const finishInterviewRef = useRef(finishInterview);
  useEffect(() => {
    finishInterviewRef.current = finishInterview;
  }, [finishInterview]);

  const advanceQuestion = useCallback(async (answerText = answerRef.current) => {
    if (finishingRef.current) return;
    if (advancingRef.current) {
      if (isLastQuestion) {
        const finalAnswer = String(answerRef.current || answerText || '').trim().slice(0, 10000);
        const retryResponses = [...responsesRef.current];
        retryResponses[questionIndex] = finalAnswer;
        responsesRef.current = retryResponses;
        setResponses(retryResponses);
        await finishInterviewRef.current(retryResponses);
      }
      return;
    }
    advancingRef.current = true;
    await stopListening(!isLastQuestion);
    window.speechSynthesis?.cancel();
    const finalAnswer = String(answerRef.current || answerText || '').trim().slice(0, 10000);
    const nextResponses = [...responsesRef.current];
    nextResponses[questionIndex] = finalAnswer;
    responsesRef.current = nextResponses;
    setResponses(nextResponses);
    setError('');

    if (isLastQuestion) {
      answerRef.current = finalAnswer;
      setAnswer(finalAnswer);
      await finishInterviewRef.current(nextResponses);
      return;
    }

    answerRef.current = '';
    setAnswer('');
    setQuestionIndex((index) => index + 1);
    setRemainingSeconds(QUESTION_SECONDS);
  }, [isLastQuestion, questionIndex, stopListening]);
  const advanceQuestionRef = useRef(advanceQuestion);
  useEffect(() => {
    advanceQuestionRef.current = advanceQuestion;
  }, [advanceQuestion]);

  useEffect(() => {
    if (
      !isInterviewStarted ||
      remainingSeconds !== 0 ||
      isEvaluating ||
      isComplete ||
      timeoutHandledRef.current
    ) return;
    timeoutHandledRef.current = true;
    advanceQuestionRef.current(answerRef.current);
  }, [isComplete, isEvaluating, isInterviewStarted, remainingSeconds, questionIndex]);

  const startInterview = () => {
    if (!mediaStream || mediaStream.getTracks().some((track) => track.readyState !== 'live')) {
      setError('Camera and microphone must both be active to start the interview.');
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setError('Recording is not supported in this browser. Please use Chrome or Edge.');
      return;
    }

    const mimeTypes = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
    const mimeType = typeof MediaRecorder.isTypeSupported === 'function'
      ? mimeTypes.find((type) => MediaRecorder.isTypeSupported(type))
      : 'video/webm';
    if (!mimeType) {
      setError('This browser cannot create a supported interview recording. Please use Chrome or Edge.');
      return;
    }

    try {
      recordingAbortedRef.current = false;
      recordingChunksRef.current = [];
      recordingBlobRef.current = null;
      const recorder = new MediaRecorder(mediaStream, {
        mimeType,
        videoBitsPerSecond: 700000,
        audioBitsPerSecond: 64000,
      });
      recorder.addEventListener('dataavailable', (event) => {
        if (event.data.size > 0) recordingChunksRef.current.push(event.data);
      });
      recorder.addEventListener('error', () => {
        recordingAbortedRef.current = true;
        setError('The browser encountered an error while recording. The interview cannot be saved.');
        setIsInterviewStarted(false);
        userPausedRecognitionRef.current = true;
        resumeRecognitionAfterStopRef.current = false;
        window.clearTimeout(recognitionRetryTimerRef.current);
        recognitionRef.current?.abort();
        recognitionRef.current = null;
        setIsListening(false);
        mediaStream.getTracks().forEach((track) => track.stop());
      });
      recorder.start(1000);
      recorderRef.current = recorder;
      setRemainingSeconds(QUESTION_SECONDS);
      setIsInterviewStarted(true);
      setError('');
    } catch (recordingError) {
      setError(recordingError.message || 'Could not start the required audio/video recording.');
    }
  };

  const speakQuestion = () => {
    if (!window.speechSynthesis || !currentQuestion) {
      setError('Question playback is not supported in this browser.');
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(currentQuestion.question);
    utterance.lang = 'en-US';
    window.speechSynthesis.speak(utterance);
  };

  if (!currentQuestion) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-white p-6 text-sm text-rose-700">
        <p>This interview session does not contain any questions.</p>
        <button type="button" onClick={onExit} className="mt-4 font-semibold underline">
          Return to Voice Interview setup
        </button>
      </div>
    );
  }

  const formatTime = (seconds) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="accent-text text-xs font-bold uppercase tracking-wider">AI Voice Interview</p>
            <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">
              {isComplete ? 'Your interview results' : `Interview for ${session.jobRole}`}
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {session.fileName} · {questions.length} questions · {session.difficulty}
            </p>
          </div>
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voice Interview Setup
          </button>
        </div>

        <ol className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {FLOW_STEPS.map((step, index) => {
            const stepNumber = index + 1;
            const activeStep = isComplete ? 5 : 4;
            const isDone = stepNumber < activeStep;
            return (
              <li
                key={step}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                  stepNumber === activeStep
                    ? 'accent-border accent-soft-bg accent-text'
                    : isDone
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800'
                }`}
              >
                {isDone ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[10px]">
                    {stepNumber}
                  </span>
                )}
                <span>{step}</span>
              </li>
            );
          })}
        </ol>
      </div>

      {(resumeProfile.candidateSummary || profileSections.some((section) => section.items?.length)) && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">AI resume snapshot</h3>
          {resumeProfile.candidateSummary && (
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {resumeProfile.candidateSummary}
            </p>
          )}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {profileSections.map(({ title, items }) => items?.length > 0 && (
              <div key={title} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</p>
                <ul className="mt-2 space-y-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {items.slice(0, 3).map((item, index) => <li key={`${title}-${index}`}>• {item}</li>)}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {error && (
        <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!isComplete ? (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(260px,0.8fr)]">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-7 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Question {questionIndex + 1} of {questions.length}
                </p>
                <span className="mt-1 inline-block rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                  {currentQuestion.category}
                </span>
              </div>
              <div className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold ${
                remainingSeconds <= 15 ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-800'
              }`}>
                <Clock3 className="h-4 w-4" />
                {formatTime(remainingSeconds)}
              </div>
            </div>

            <h3 className="mt-5 text-xl font-semibold leading-relaxed text-slate-900 dark:text-slate-100">
              {currentQuestion.question}
            </h3>

            {!isInterviewStarted ? (
              <div className="mt-6 rounded-xl border border-indigo-200 bg-indigo-50 p-4">
                <p className="text-sm font-semibold text-indigo-950">Ready to begin?</p>
                <p className="mt-1 text-xs leading-relaxed text-indigo-900">
                  Your camera and microphone will be recorded continuously. Speak your answer; the
                  timer advances to the next question at 90 seconds.
                </p>
                <button
                  type="button"
                  onClick={startInterview}
                  className="accent-bg mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white"
                >
                  <Camera className="h-4 w-4" />
                  Start interview recording
                </button>
              </div>
            ) : (
              <>
                <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">Speak your answer</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={speakQuestion}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Volume2 className="h-4 w-4" />
                      Repeat question
                    </button>
                    <button
                      type="button"
                      onClick={isListening ? stopListening : startListening}
                      disabled={isEvaluating}
                      className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                        isListening
                          ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                          : 'accent-bg text-white'
                      } disabled:cursor-not-allowed disabled:opacity-50`}
                    >
                      {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                      {isListening ? 'Pause transcription' : 'Resume transcription'}
                    </button>
                  </div>
                </div>
                <div
                  aria-live="polite"
                  className="mt-2 min-h-32 whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm leading-relaxed text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {answer || (isListening ? 'Listening… speak clearly into your microphone.' : 'Your spoken words will appear here.')}
                </div>
                <p className="mt-1.5 text-xs text-slate-500">
                  Speech is recorded as audio/video; this transcript is used for the combined evaluation at the end.
                </p>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => advanceQuestionRef.current(answerRef.current)}
                    disabled={isEvaluating}
                    className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800"
                  >
                    {isLastQuestion ? 'Finish now' : 'Skip answer'}
                  </button>
                  <button
                    type="button"
                    onClick={() => advanceQuestionRef.current(answerRef.current)}
                    disabled={isEvaluating}
                    className="accent-bg inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isEvaluating ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        {recordingSaved ? 'Evaluating all answers…' : 'Saving recording…'}
                      </>
                    ) : isLastQuestion ? (
                      <>Finish interview & get results <ArrowRight className="h-4 w-4" /></>
                    ) : (
                      <>Continue <ArrowRight className="h-4 w-4" /></>
                    )}
                  </button>
                </div>
                {isLastQuestion && error && !isEvaluating && (
                  <button
                    type="button"
                    onClick={() => advanceQuestionRef.current(answerRef.current)}
                    className="mt-3 text-xs font-semibold text-indigo-700 underline"
                  >
                    Retry saving the recording and completing the interview
                  </button>
                )}
              </>
            )}
          </section>

          <aside className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Required camera</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {isInterviewStarted ? 'Audio/video recording in progress' : 'Camera and microphone are required'}
                </p>
              </div>
              <span className={`h-2.5 w-2.5 rounded-full ${isInterviewStarted ? 'animate-pulse bg-rose-600' : 'bg-emerald-500'}`} />
            </div>
            <div className="mt-3 flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-slate-950">
              <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
            </div>
            <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <p className="flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                Admin-only storage · deleted after 30 days
              </p>
              <p className="mt-1">Your recording is saved to your interview session and can only be viewed by authorized administrators.</p>
            </div>
          </aside>
        </div>
      ) : (
        <div className="space-y-5">
          <section className="grid gap-4 md:grid-cols-2">
            <ScoreGauge
              score={evaluation?.overallScore || 0}
              label="Overall interview score"
              subtitle={`${questions.length} responses evaluated together`}
            />
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Overall feedback</p>
              <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {evaluation?.summary}
              </p>
            </div>
          </section>

          <section className="grid gap-4 md:grid-cols-2">
            <FeedbackList title="Strengths" items={evaluation?.strengths || []} emptyText="No strengths were identified." />
            <FeedbackList title="Improvement suggestions" items={evaluation?.improvements || []} emptyText="No improvement suggestions were returned." />
          </section>

          <section className="space-y-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Question-by-question feedback</h3>
            {questions.map((question, index) => {
              const answerEvaluation = evaluation?.evaluations?.[index];
              return (
                <article key={question.id || index} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex-1">
                      <p className="text-xs font-semibold text-slate-500">Question {index + 1} · {question.category}</p>
                      <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{question.question}</p>
                    </div>
                    <span className={`rounded-full px-3 py-1 text-sm font-bold ${
                      answerEvaluation?.score >= 80
                        ? 'bg-emerald-50 text-emerald-700'
                        : answerEvaluation?.score >= 60
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-rose-50 text-rose-700'
                    }`}>
                      {answerEvaluation?.score ?? 0}/100
                    </span>
                  </div>
                  {responses[index] && (
                    <p className="mt-3 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {responses[index]}
                    </p>
                  )}
                  <p className="mt-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                    {answerEvaluation?.feedback}
                  </p>
                </article>
              );
            })}
          </section>

          <div className="flex flex-wrap justify-between gap-3">
            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Voice Interview
            </button>
            <span className="inline-flex items-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Recording saved for administrator review until {recordingExpiresAt
                ? new Date(recordingExpiresAt).toLocaleDateString()
                : '30 days after the interview'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

function FeedbackList({ title, items, emptyText }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
        <Sparkles className="accent-text h-4 w-4" />
        {title}
      </h3>
      {items.length > 0 ? (
        <ul className="mt-3 space-y-2">
          {items.map((item, index) => (
            <li key={`${item}-${index}`} className="flex items-start gap-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              <span className="accent-text mt-1">•</span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-slate-500">{emptyText}</p>
      )}
    </div>
  );
}
