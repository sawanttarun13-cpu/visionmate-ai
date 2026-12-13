import { useState } from 'react';
import { Check, PhoneCall, Radar, Radio, Shield, Trash2, Volume2 } from 'lucide-react';
import {
  COMPANION_VOICES,
  type CameraFacingMode,
  type CompanionVoiceName,
  type LiveEngineMode,
  type SceneDetailLevel,
  type UserSettings,
} from '../types/vision';
import type { SpeechVoiceOption } from '../services/speechService';
import { clampSpeechRate, validateEmergencyContact } from '../utils/validators';
import { SceneDetailSelector } from '../components/SceneDetailSelector';

interface SettingsProps {
  settings: UserSettings;
  voices: SpeechVoiceOption[];
  speechSupported: boolean;
  historyCount: number;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onTestVoice: () => void;
  onClearHistory: () => void;
  onOpenEmergency: () => void;
}

export function Settings({
  settings,
  voices,
  speechSupported,
  historyCount,
  onUpdateSettings,
  onTestVoice,
  onClearHistory,
  onOpenEmergency,
}: SettingsProps) {
  const [contactName, setContactName] = useState(settings.emergencyContact.name);
  const [contactPhone, setContactPhone] = useState(settings.emergencyContact.phone);
  const [contactNotes, setContactNotes] = useState(settings.emergencyContact.notes ?? '');
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactSaved, setContactSaved] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const handleSaveContact = (e: React.FormEvent) => {
    e.preventDefault();
    const candidate = {
      name: contactName.trim(),
      phone: contactPhone.trim(),
      notes: contactNotes.trim(),
    };
    const check = validateEmergencyContact(candidate);
    if (!check.valid) {
      setContactError(check.error || 'Please check your emergency contact details.');
      setContactSaved(false);
      return;
    }

    setContactError(null);
    onUpdateSettings({ emergencyContact: candidate });
    setContactSaved(true);
    setTimeout(() => setContactSaved(false), 3000);
  };

  const handleClearContact = () => {
    setContactName('');
    setContactPhone('');
    setContactNotes('');
    setContactError(null);
    onUpdateSettings({
      emergencyContact: { name: '', phone: '', notes: '' },
    });
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="space-y-1 border-b border-slate-800/80 pb-4">
        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
          Settings &amp; Accessibility
        </h1>
        <p className="text-sm text-slate-400">
          All preferences are saved locally on this device.
        </p>
      </div>

      {/* Two-Tier Live Companion & On-Device Radar */}
      <section
        aria-labelledby="settings-live-companion-heading"
        className="rounded-2xl border border-slate-800 bg-[#161B22] p-5 space-y-5"
      >
        <div>
          <h2 id="settings-live-companion-heading" className="text-base font-bold text-white">
            Live Companion &amp; On-Device Radar
          </h2>
          <p className="text-xs text-slate-400">
            Configure the real-time Gemini Live voice companion and local &lt;100ms obstacle detection
          </p>
        </div>

        <div className="space-y-2">
          <span className="block text-sm font-semibold text-slate-200">Default Walking Engine</span>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {(
              [
                {
                  value: 'companion',
                  label: 'Live Companion (Voice + Video)',
                  Icon: Radio,
                },
                {
                  value: 'snapshot',
                  label: 'Low-Data Snapshot Mode',
                  Icon: Radar,
                },
              ] as Array<{ value: LiveEngineMode; label: string; Icon: typeof Radio }>
            ).map(({ value, label, Icon }) => {
              const selected = settings.liveEngineMode === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onUpdateSettings({ liveEngineMode: value })}
                  className={`min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                    selected
                      ? 'border-teal-400 bg-teal-400/15 text-teal-200'
                      : 'border-slate-700 bg-[#0E1116] text-slate-300 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2 rounded-xl border border-slate-800 bg-[#0E1116] p-4">
          <label htmlFor="companion-voice-select" className="block text-sm font-semibold text-white">
            Live Companion Voice (Gemini Live)
          </label>
          <select
            id="companion-voice-select"
            value={settings.companionVoiceName}
            onChange={(e) =>
              onUpdateSettings({
                companionVoiceName: e.target.value as CompanionVoiceName,
              })
            }
            className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#161B22] px-3 py-2 text-sm text-white"
          >
            {COMPANION_VOICES.map((voice) => (
              <option key={voice.value} value={voice.value}>
                {voice.label} — {voice.description}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="min-h-[56px] flex items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#0E1116] px-4 py-3 cursor-pointer">
            <span>
              <span className="block text-sm font-semibold text-white">
                Fast On-Device Obstacle Radar
              </span>
              <span className="block text-xs text-slate-400">
                Detect approaching people, chairs, bags, and vehicles locally in &lt;100ms
              </span>
            </span>
            <input
              type="checkbox"
              checked={settings.localRadarEnabled}
              onChange={(e) => onUpdateSettings({ localRadarEnabled: e.target.checked })}
              className="h-5 w-5 accent-teal-400 rounded"
            />
          </label>

          <label className="min-h-[56px] flex items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#0E1116] px-4 py-3 cursor-pointer">
            <span>
              <span className="block text-sm font-semibold text-white">
                Bounding-Box Overlay
              </span>
              <span className="block text-xs text-slate-400">
                Show high-contrast obstacle boxes and zones on the viewfinder
              </span>
            </span>
            <input
              type="checkbox"
              checked={settings.localRadarOverlayVisible}
              onChange={(e) =>
                onUpdateSettings({ localRadarOverlayVisible: e.target.checked })
              }
              className="h-5 w-5 accent-teal-400 rounded"
            />
          </label>

          <label className="min-h-[56px] flex items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#0E1116] px-4 py-3 cursor-pointer sm:col-span-2">
            <span>
              <span className="block text-sm font-semibold text-white">
                Haptic Vibration Warnings
              </span>
              <span className="block text-xs text-slate-400">
                Double-pulse vibration for imminent center hazards and single pulse for side cautions on supported devices
              </span>
            </span>
            <input
              type="checkbox"
              checked={settings.hapticFeedbackEnabled}
              onChange={(e) =>
                onUpdateSettings({ hapticFeedbackEnabled: e.target.checked })
              }
              className="h-5 w-5 accent-teal-400 rounded"
            />
          </label>
        </div>
      </section>

      {/* Voice & Scene Description Preferences */}
      <section
        aria-labelledby="settings-voice-heading"
        className="rounded-2xl border border-slate-800 bg-[#161B22] p-5 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="settings-voice-heading" className="text-base font-bold text-white">
              Voice Output &amp; Description Detail
            </h2>
            <p className="text-xs text-slate-400">
              Adjust how VisionMate speaks and how detailed scene descriptions are
            </p>
          </div>
          <button
            type="button"
            disabled={!speechSupported}
            onClick={onTestVoice}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-teal-400/60 bg-teal-400/10 px-4 py-2 text-xs font-semibold text-teal-200 hover:bg-teal-400/20 disabled:opacity-40 whitespace-nowrap"
          >
            <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Test Voice</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="min-h-[56px] flex items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#0E1116] px-4 py-3 cursor-pointer">
            <span>
              <span className="block text-sm font-semibold text-white">Voice Output</span>
              <span className="block text-xs text-slate-400">
                Allow spoken audio responses via text-to-speech
              </span>
            </span>
            <input
              type="checkbox"
              checked={settings.voiceOutputEnabled}
              onChange={(e) =>
                onUpdateSettings({ voiceOutputEnabled: e.target.checked })
              }
              className="h-5 w-5 accent-teal-400 rounded"
            />
          </label>

          <label className="min-h-[56px] flex items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#0E1116] px-4 py-3 cursor-pointer">
            <span>
              <span className="block text-sm font-semibold text-white">
                Auto-Speak Responses
              </span>
              <span className="block text-xs text-slate-400">
                Read AI responses aloud automatically when ready
              </span>
            </span>
            <input
              type="checkbox"
              checked={settings.autoSpeakResponses}
              onChange={(e) =>
                onUpdateSettings({ autoSpeakResponses: e.target.checked })
              }
              className="h-5 w-5 accent-teal-400 rounded"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-slate-800 bg-[#0E1116] p-4">
            <div className="flex items-center justify-between">
              <label htmlFor="speech-rate-slider" className="text-sm font-semibold text-white">
                Speech Speed
              </label>
              <span className="font-mono text-sm font-semibold text-teal-300 tabular-nums">
                {settings.speechRate.toFixed(1)}x
              </span>
            </div>
            <input
              id="speech-rate-slider"
              type="range"
              min="0.6"
              max="1.8"
              step="0.1"
              value={settings.speechRate}
              onChange={(e) =>
                onUpdateSettings({ speechRate: clampSpeechRate(Number(e.target.value)) })
              }
              className="w-full accent-teal-400 h-2 cursor-pointer"
            />
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>Slower (0.6x)</span>
              <span>Normal (1.0x)</span>
              <span>Faster (1.8x)</span>
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-slate-800 bg-[#0E1116] p-4">
            <label htmlFor="preferred-voice-select" className="block text-sm font-semibold text-white">
              Preferred Voice
            </label>
            <select
              id="preferred-voice-select"
              value={settings.preferredVoiceUri}
              disabled={!speechSupported || voices.length === 0}
              onChange={(e) => onUpdateSettings({ preferredVoiceUri: e.target.value })}
              className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#161B22] px-3 py-2 text-sm text-white disabled:opacity-50"
            >
              <option value="">System Default Voice</option>
              {voices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
            {!speechSupported ? (
              <p className="text-xs text-amber-300">
                Browser speech synthesis is unavailable in this environment.
              </p>
            ) : null}
          </div>
        </div>

        <div className="pt-2 border-t border-slate-800">
          <SceneDetailSelector
            value={settings.sceneDetailLevel}
            onChange={(level: SceneDetailLevel) =>
              onUpdateSettings({ sceneDetailLevel: level })
            }
          />
        </div>
      </section>

      {/* Camera & Accessibility Preferences */}
      <section
        aria-labelledby="settings-camera-a11y-heading"
        className="rounded-2xl border border-slate-800 bg-[#161B22] p-5 space-y-4"
      >
        <h2 id="settings-camera-a11y-heading" className="text-base font-bold text-white">
          Camera &amp; Accessibility
        </h2>

        <div className="space-y-2">
          <span className="block text-sm font-semibold text-slate-200">Default Camera Lens</span>
          <div className="grid grid-cols-2 gap-2.5 max-w-md">
            {(
              [
                { value: 'environment', label: 'Rear Camera (Default)' },
                { value: 'user', label: 'Front Camera' },
              ] as Array<{ value: CameraFacingMode; label: string }>
            ).map((opt) => {
              const selected = settings.preferredCamera === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onUpdateSettings({ preferredCamera: opt.value })}
                  className={`min-h-[48px] rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                    selected
                      ? 'border-teal-400 bg-teal-400/15 text-teal-200'
                      : 'border-slate-700 bg-[#0E1116] text-slate-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 pt-2">
          <label className="min-h-[56px] flex items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#0E1116] px-4 py-3 cursor-pointer">
            <span>
              <span className="block text-sm font-semibold text-white">
                Live Walking: Alerts Only
              </span>
              <span className="block text-xs text-slate-400">
                Stay silent on clear scenery and speak only when hazards appear
              </span>
            </span>
            <input
              type="checkbox"
              checked={settings.liveAlertsOnly}
              onChange={(e) => onUpdateSettings({ liveAlertsOnly: e.target.checked })}
              className="h-5 w-5 accent-teal-400 rounded"
            />
          </label>

          <label className="min-h-[56px] flex items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#0E1116] px-4 py-3 cursor-pointer">
            <span>
              <span className="block text-sm font-semibold text-white">
                Hazard Alert Chime
              </span>
              <span className="block text-xs text-slate-400">
                Play a brief audio tone before spoken High or Medium walking alerts
              </span>
            </span>
            <input
              type="checkbox"
              checked={settings.liveAlertChimeEnabled}
              onChange={(e) =>
                onUpdateSettings({ liveAlertChimeEnabled: e.target.checked })
              }
              className="h-5 w-5 accent-teal-400 rounded"
            />
          </label>

          <label className="min-h-[56px] flex items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#0E1116] px-4 py-3 cursor-pointer">
            <span>
              <span className="block text-sm font-semibold text-white">Large Text Mode</span>
              <span className="block text-xs text-slate-400">
                Increases interface font sizes across all screens
              </span>
            </span>
            <input
              type="checkbox"
              checked={settings.largeTextMode}
              onChange={(e) => onUpdateSettings({ largeTextMode: e.target.checked })}
              className="h-5 w-5 accent-teal-400 rounded"
            />
          </label>

          <label className="min-h-[56px] flex items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#0E1116] px-4 py-3 cursor-pointer">
            <span>
              <span className="block text-sm font-semibold text-white">Reduce Motion</span>
              <span className="block text-xs text-slate-400">
                Disables animations and transitions throughout the app
              </span>
            </span>
            <input
              type="checkbox"
              checked={settings.reducedMotion}
              onChange={(e) => onUpdateSettings({ reducedMotion: e.target.checked })}
              className="h-5 w-5 accent-teal-400 rounded"
            />
          </label>
        </div>
      </section>

      {/* Emergency Contact Configuration */}
      <section
        aria-labelledby="settings-emergency-heading"
        className="rounded-2xl border border-slate-800 bg-[#161B22] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="settings-emergency-heading" className="text-base font-bold text-white">
              Emergency Contact
            </h2>
            <p className="text-xs text-slate-400">
              Accessible via the Emergency button without relying on AI or internet access
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenEmergency}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-rose-500/60 bg-rose-950/50 px-3.5 py-2 text-xs font-semibold text-rose-100 hover:bg-rose-900/60 whitespace-nowrap"
          >
            <PhoneCall className="h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
            <span>Open Emergency Panel</span>
          </button>
        </div>

        <form onSubmit={handleSaveContact} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="emergency-name" className="block text-xs font-semibold text-slate-300">
                Contact Name
              </label>
              <input
                id="emergency-name"
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="e.g., Maya Patel (Caregiver)"
                className="min-h-[48px] w-full rounded-xl border border-slate-700 bg-[#0E1116] px-4 py-2.5 text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="emergency-phone" className="block text-xs font-semibold text-slate-300">
                Phone Number
              </label>
              <input
                id="emergency-phone"
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="e.g., +1 555-0199"
                className="min-h-[48px] w-full rounded-xl border border-slate-700 bg-[#0E1116] px-4 py-2.5 text-sm text-white placeholder:text-slate-500 font-mono"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="emergency-notes" className="block text-xs font-semibold text-slate-300">
              Optional Notes
            </label>
            <input
              id="emergency-notes"
              type="text"
              value={contactNotes}
              onChange={(e) => setContactNotes(e.target.value)}
              placeholder="e.g., Primary family contact"
              className="min-h-[48px] w-full rounded-xl border border-slate-700 bg-[#0E1116] px-4 py-2.5 text-sm text-white placeholder:text-slate-500"
            />
          </div>

          {contactError ? (
            <p role="alert" className="text-xs font-medium text-rose-300">
              {contactError}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-teal-400 px-5 py-2.5 text-sm font-bold text-[#042F2E] hover:bg-teal-300 transition-colors"
            >
              {contactSaved ? (
                <>
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Contact Saved</span>
                </>
              ) : (
                <span>Save Emergency Contact</span>
              )}
            </button>

            {settings.emergencyContact.phone ? (
              <button
                type="button"
                onClick={handleClearContact}
                className="min-h-[48px] rounded-xl border border-slate-700 bg-[#0E1116] px-4 py-2.5 text-sm font-semibold text-slate-300 hover:text-white"
              >
                Remove Saved Contact
              </button>
            ) : null}
          </div>
        </form>
      </section>

      {/* Privacy & Local Data */}
      <section
        aria-labelledby="settings-privacy-heading"
        className="rounded-2xl border border-slate-800 bg-[#161B22] p-5 space-y-4"
      >
        <div className="flex items-center gap-2.5">
          <Shield className="h-5 w-5 text-teal-300 shrink-0" aria-hidden="true" />
          <h2 id="settings-privacy-heading" className="text-base font-bold text-white">
            Privacy &amp; Data Control
          </h2>
        </div>

        <ul className="space-y-2 text-sm leading-relaxed text-slate-300 list-disc pl-5">
          <li>
            <strong>Camera activation:</strong> The camera starts only when you press Start
            Camera or trigger a visual scan, and stops automatically when you leave the Home
            view.
          </li>
          <li>
            <strong>On-device obstacle radar:</strong> Fast local obstacle detection runs
            entirely inside your browser without uploading video frames to the cloud.
          </li>
          <li>
            <strong>Live AI analysis:</strong> Images and Live Companion streams (1 FPS camera
            + mic audio) are sent to the server-side Gemini AI service only while you actively run
            an analysis or Live Companion session.
          </li>
          <li>
            <strong>Local storage:</strong> Your settings and text analysis history are stored
            only in this browser&apos;s local storage. Captured photos are never saved to history
            unless you opt in below.
          </li>
        </ul>

        <label className="min-h-[56px] flex items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#0E1116] px-4 py-3 cursor-pointer">
          <span>
            <span className="block text-sm font-semibold text-white">
              Save Captured Photos in Local History (Optional)
            </span>
            <span className="block text-xs text-slate-400">
              Off by default. Turn on only if you want thumbnails saved alongside history text.
            </span>
          </span>
          <input
            type="checkbox"
            checked={settings.saveImagesLocally}
            onChange={(e) => onUpdateSettings({ saveImagesLocally: e.target.checked })}
            className="h-5 w-5 accent-teal-400 rounded"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
          <p className="text-xs text-slate-400">
            Saved history entries:{' '}
            <span className="font-mono font-semibold text-slate-200 tabular-nums">
              {historyCount}
            </span>
          </p>

          {!confirmClear ? (
            <button
              type="button"
              disabled={historyCount === 0}
              onClick={() => setConfirmClear(true)}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#0E1116] px-4 py-2 text-xs font-semibold text-slate-200 hover:border-rose-400/70 hover:text-rose-200 disabled:opacity-40"
            >
              <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Clear All History</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClearHistory();
                  setConfirmClear(false);
                }}
                className="min-h-[44px] rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-500"
              >
                Confirm Delete All
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[44px] rounded-xl border border-slate-700 bg-[#0E1116] px-3.5 py-2 text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
