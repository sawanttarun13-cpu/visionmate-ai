import { useState } from 'react';
import { ChevronDown, ChevronUp, Clock, Square, Trash2, Volume2 } from 'lucide-react';
import {
  DETAIL_LEVEL_LABELS,
  FEATURE_MODE_LABELS,
  type HistoryItem,
} from '../types/vision';
import { SafetyAlert } from '../components/SafetyAlert';

interface HistoryProps {
  items: HistoryItem[];
  saveImagesLocally: boolean;
  isSpeaking: boolean;
  speechSupported: boolean;
  onRepeatText: (text: string) => void;
  onStopSpeaking: () => void;
  onDeleteItem: (id: string) => void;
  onClearAll: () => void;
}

export function History({
  items,
  saveImagesLocally,
  isSpeaking,
  speechSupported,
  onRepeatText,
  onStopSpeaking,
  onDeleteItem,
  onClearAll,
}: HistoryProps) {
  const [expandedId, setExpandedId] = useState<string | null>(items[0]?.id ?? null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800/80 pb-4">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
            Analysis History
          </h1>
          <p className="text-sm text-slate-400">
            Stored locally on this device ·{' '}
            {saveImagesLocally
              ? 'Image thumbnails enabled in Settings'
              : 'Photos are not saved (text-only privacy mode)'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isSpeaking ? (
            <button
              type="button"
              onClick={onStopSpeaking}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-rose-400/70 bg-rose-950/50 px-3.5 py-2 text-xs font-semibold text-rose-100 hover:bg-rose-900/60"
            >
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              <span>Stop Speaking</span>
            </button>
          ) : null}

          {items.length > 0 ? (
            !confirmClearAll ? (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#161B22] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-rose-400/70 hover:text-rose-200 transition-colors"
              >
                <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Clear All History</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClearAll(false);
                  }}
                  className="min-h-[44px] rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-500"
                >
                  Confirm Clear All
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="min-h-[44px] rounded-xl border border-slate-700 bg-[#161B22] px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white"
                >
                  Cancel
                </button>
              </div>
            )
          ) : null}
        </div>
      </div>

      {items.length === 0 ? (
        <section className="rounded-2xl border border-slate-800 bg-[#161B22] p-8 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-700 bg-[#0E1116]">
            <Clock className="h-6 w-6 text-slate-400" aria-hidden="true" />
          </div>
          <h2 className="text-base font-bold text-white">No saved analyses yet</h2>
          <p className="mx-auto max-w-md text-sm text-slate-400 leading-relaxed">
            When you run Describe Surroundings, Safety Scan, Read Text, Find Object, or Ask
            VisionMate, successful responses appear here so you can replay or review them anytime.
          </p>
        </section>
      ) : (
        <ul className="space-y-3.5" aria-label="Recent VisionMate analyses">
          {items.map((item) => {
            const isExpanded = expandedId === item.id;
            const formattedTime = new Date(item.timestamp).toLocaleString([], {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            });
            const modeLabel = FEATURE_MODE_LABELS[item.mode];

            return (
              <li
                key={item.id}
                className="rounded-2xl border border-slate-800 bg-[#161B22] overflow-hidden"
              >
                <div className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span className="font-semibold text-teal-300">{modeLabel}</span>
                        {item.detailLevel ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{DETAIL_LEVEL_LABELS[item.detailLevel]}</span>
                          </>
                        ) : null}
                        <span aria-hidden="true">·</span>
                        <time className="font-mono tabular-nums" dateTime={item.timestamp}>
                          {formattedTime}
                        </time>
                      </div>

                      <p className="text-sm font-semibold text-slate-200">{item.userQuestion}</p>
                      <p className="text-sm leading-relaxed text-white">{item.result.summary}</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={!speechSupported}
                        onClick={() => onRepeatText(item.result.speak_response)}
                        aria-label={`Repeat spoken response for ${modeLabel} from ${formattedTime}`}
                        className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0E1116] px-3 py-2 text-xs font-semibold text-slate-100 hover:border-teal-400 hover:text-teal-200 disabled:opacity-40 whitespace-nowrap"
                      >
                        <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Repeat</span>
                      </button>

                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        aria-label={`${isExpanded ? 'Hide' : 'Show'} details for ${modeLabel} from ${formattedTime}`}
                        onClick={() => setExpandedId(isExpanded ? null : item.id)}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-700 bg-[#0E1116] text-slate-300 hover:text-white"
                      >
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteItem(item.id)}
                        aria-label={`Delete ${modeLabel} entry from ${formattedTime}`}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-700 bg-[#0E1116] text-slate-400 hover:border-rose-400/70 hover:text-rose-200"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {isExpanded ? (
                    <div className="pt-3 border-t border-slate-800/80 space-y-3">
                      {item.imageDataUrl ? (
                        <div className="max-w-xs overflow-hidden rounded-xl border border-slate-800 bg-[#0E1116]">
                          <img
                            src={item.imageDataUrl}
                            alt={`Saved snapshot for ${modeLabel}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-auto object-cover"
                          />
                        </div>
                      ) : null}

                      {item.result.mode === 'safety_scan' && item.result.priority ? (
                        <SafetyAlert
                          priority={item.result.priority}
                          hazards={item.result.potential_hazards}
                        />
                      ) : null}

                      {item.result.extracted_text ? (
                        <div className="rounded-xl border border-slate-800 bg-[#0E1116] p-3.5">
                          <p className="text-xs font-semibold text-slate-400 mb-1.5">
                            Extracted Text
                          </p>
                          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-white">
                            {item.result.extracted_text}
                          </pre>
                        </div>
                      ) : null}

                      {item.result.observations.length > 0 ? (
                        <div className="space-y-1.5">
                          <p className="text-xs font-semibold text-slate-400">Observations</p>
                          <ul className="space-y-1 text-sm text-slate-200 list-disc pl-5">
                            {item.result.observations.map((obs, idx) => (
                              <li key={`${obs}-${idx}`}>{obs}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      <p className="text-xs text-slate-400">{item.result.confidence_note}</p>
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
