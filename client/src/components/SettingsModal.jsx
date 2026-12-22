import { X, KeyRound, Sparkles, Cpu, Palette } from 'lucide-react';

const THEME_OPTIONS = [
  { id: 'deep-peach', label: 'Deep Peach', hex: '#B45336' },
  { id: 'coral', label: 'Coral', hex: '#F08883' },
  { id: 'lavender', label: 'Lavender', hex: '#C0ADE9' },
  { id: 'terracotta', label: 'Terracotta', hex: '#D88B78' },
  { id: 'olive', label: 'Olive', hex: '#BDBF7A' },
];

export function SettingsModal({
  isOpen,
  onClose,
  settings,
  onChange,
  health,
  accentTheme = 'deep-peach',
  onAccentThemeChange,
}) {
  if (!isOpen) return null;

  const isGemini = settings.provider === 'gemini';
  const envConfigured = isGemini
    ? health?.providers?.geminiConfigured
    : health?.providers?.openaiConfigured;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">AI & RAG Settings</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Choose LLM provider, model, and semantic matching</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700">AI Provider</label>
            <div className="mt-2 grid grid-cols-2 gap-3">
              {[
                { id: 'gemini', name: 'Google Gemini', desc: 'gemini-3.8-flash + embeddings' },
                { id: 'openai', name: 'OpenAI', desc: 'gpt-4o-mini + embeddings' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    onChange({
                      ...settings,
                      provider: item.id,
                      model:
                        item.id === 'gemini'
                          ? health?.providers?.geminiModel || 'gemini-3.8-flash'
                          : health?.providers?.openaiModel || 'gpt-4o-mini',
                    })
                  }
                  className={`rounded-xl border p-3 text-left transition ${
                    settings.provider === item.id
                      ? 'border-indigo-600 bg-indigo-50/60 ring-1 ring-indigo-600'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="text-sm font-semibold text-slate-900">{item.name}</div>
                  <div className="mt-0.5 text-xs text-slate-500">{item.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">Model Name</label>
            <input
              type="text"
              value={settings.model}
              onChange={(e) => onChange({ ...settings, model: e.target.value })}
              placeholder={isGemini ? 'gemini-3.8-flash' : 'gpt-4o-mini'}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-hidden"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(isGemini
                ? ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.1-flash-lite', 'gemini-4-hydrogen']
                : ['gpt-4o-mini', 'gpt-4o']
              ).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChange({ ...settings, model: preset })}
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                    settings.model === preset
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
                <KeyRound className="h-4 w-4 text-slate-400" />
                API Key Override (Optional)
              </label>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  envConfigured
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-amber-50 text-amber-700'
                }`}
              >
                {envConfigured ? 'Configured in server/.env' : 'Not set in server/.env'}
              </span>
            </div>
            <input
              type="password"
              value={settings.apiKey}
              onChange={(e) => onChange({ ...settings, apiKey: e.target.value })}
              placeholder={
                envConfigured
                  ? 'Leave blank to use server/.env key'
                  : `Paste ${isGemini ? 'GEMINI_API_KEY' : 'OPENAI_API_KEY'} for this session`
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-hidden"
            />
            <p className="mt-1 text-xs text-slate-500">
              Session-only override; sent only to your local backend API and never saved to MongoDB.
            </p>
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <input
              type="checkbox"
              checked={settings.enableRag}
              onChange={(e) => onChange({ ...settings, enableRag: e.target.checked })}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <div>
              <div className="flex items-center gap-1.5 text-sm font-medium text-slate-900">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                Enable RAG & Embeddings Semantic Matching
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                Chunks the resume, computes embeddings against job requirements, and grounds the LLM evaluation in retrieved resume evidence.
              </p>
            </div>
          </label>
          {onAccentThemeChange && (
            <div>
              <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                <Palette className="h-4 w-4 text-slate-400" />
                Color Theme
              </label>
              <div className="mt-2 grid grid-cols-5 gap-2">
                {THEME_OPTIONS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onAccentThemeChange(t.id)}
                    className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-medium transition ${
                      accentTheme === t.id
                        ? 'accent-border accent-soft-bg accent-text ring-1'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span
                      className="h-4 w-4 rounded-full border border-black/10"
                      style={{ backgroundColor: t.hex }}
                    />
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="accent-bg rounded-lg px-4 py-2 text-sm font-medium text-white transition"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
