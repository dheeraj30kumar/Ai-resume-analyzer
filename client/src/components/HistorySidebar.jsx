import { Search, Trash2, Clock, Database, RefreshCw } from 'lucide-react';
import { getScoreColor } from '../utils/scoreColors';

export function HistorySidebar({
  items,
  selectedId,
  searchQuery,
  onSearchChange,
  onSelect,
  onDelete,
  onRefresh,
  isLoading,
  dbConnected,
  error,
}) {
  return (
    <aside className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Analysis History</h2>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          title="Refresh history"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="relative mt-3">
        <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search filename or role..."
          className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-800"
        />
      </div>

      {!dbConnected && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          MongoDB is offline. Start MongoDB locally to persist and browse past analyses.
        </div>
      )}

      {error && dbConnected && (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-0.5">
        {items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
            {dbConnected
              ? 'No saved analyses yet. Upload a resume to get started.'
              : 'History unavailable while MongoDB is disconnected.'}
          </div>
        ) : (
          items.map((item) => {
            const atsScore = item?.atsEvaluation?.overallScore ?? 0;
            const jdMatch = item?.jdComparison?.matchPercentage ?? 0;
            const badge = getScoreColor(atsScore);
            const active = selectedId === item._id;

            return (
              <div
                key={item._id}
                onClick={() => onSelect(item._id)}
                className={`group cursor-pointer rounded-xl border p-3 transition ${
                  active
                    ? 'border-indigo-500 bg-indigo-50/50 ring-1 ring-indigo-500'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-900">
                      {item.jobTitle || item.detectedRole}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500">{item.fileName}</p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(item._id);
                    }}
                    title="Delete record"
                    className="rounded-md p-1 text-slate-400 opacity-0 transition group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className={`rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${badge.badge}`}>
                      ATS {atsScore}%
                    </span>
                    <span className="rounded-md border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      JD {jdMatch}%
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                    <Clock className="h-3 w-3" />
                    {new Date(item.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
