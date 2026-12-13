import { useEffect, useRef, useState } from 'react';
import { PhoneCall, Settings, ShieldAlert, X } from 'lucide-react';
import type { EmergencyContact } from '../types/vision';
import { buildSafeTelHref } from '../utils/validators';

interface EmergencyModalProps {
  open: boolean;
  contact: EmergencyContact;
  onClose: () => void;
  onOpenSettings: () => void;
}

export function EmergencyModal({
  open,
  contact,
  onClose,
  onOpenSettings,
}: EmergencyModalProps) {
  const [confirmReady, setConfirmReady] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (open) {
      setConfirmReady(false);
      closeButtonRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const telHref = buildSafeTelHref(contact.phone);
  const hasContact = Boolean(contact.name.trim() && telHref);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="emergency-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-rose-500/50 bg-[#161B22] p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-rose-500/40 bg-rose-950/60">
              <ShieldAlert className="h-6 w-6 text-rose-300" aria-hidden="true" />
            </div>
            <div>
              <h2 id="emergency-modal-title" className="text-lg font-bold text-white">
                Emergency Assistance
              </h2>
              <p className="text-xs text-slate-400">Works independently of AI services</p>
            </div>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close emergency dialog"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-700 bg-[#0E1116] text-slate-300 hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0E1116] p-4 space-y-2 text-sm">
          <p className="font-semibold text-slate-200">Important notice</p>
          <p className="text-slate-300 leading-relaxed">
            VisionMate AI does not automatically place calls. Confirming below opens your
            device&apos;s phone calling interface using a standard phone link so you can dial
            directly.
          </p>
        </div>

        {hasContact && telHref ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-700/80 bg-[#0E1116] p-4">
              <p className="text-xs text-slate-400">Saved Emergency Contact</p>
              <p className="mt-1 text-base font-bold text-white">{contact.name}</p>
              <p className="font-mono text-sm text-teal-300 tabular-nums">{contact.phone}</p>
              {contact.notes ? (
                <p className="mt-1 text-xs text-slate-400">{contact.notes}</p>
              ) : null}
            </div>

            {!confirmReady ? (
              <button
                type="button"
                onClick={() => setConfirmReady(true)}
                className="w-full min-h-[52px] inline-flex items-center justify-center gap-2.5 rounded-xl bg-rose-600 px-5 py-3 text-base font-bold text-white hover:bg-rose-500 transition-colors"
              >
                <PhoneCall className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>Confirm Call to {contact.name}</span>
              </button>
            ) : (
              <div className="space-y-2.5">
                <p className="text-xs font-medium text-amber-200">
                  Press below to open your phone dialer for {contact.name} ({contact.phone}):
                </p>
                <a
                  href={telHref}
                  className="w-full min-h-[52px] inline-flex items-center justify-center gap-2.5 rounded-xl bg-rose-500 px-5 py-3 text-base font-bold text-white hover:bg-rose-400 transition-colors"
                >
                  <PhoneCall className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>Open Phone Dialer Now</span>
                </a>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-slate-300 leading-relaxed">
              No emergency contact is saved yet. Add a trusted caregiver, family member, or
              local emergency number in Settings so it is always one tap away.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-400 px-5 py-3 text-sm font-bold text-[#042F2E] hover:bg-teal-300 transition-colors"
            >
              <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Configure Emergency Contact</span>
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            className="min-h-[44px] text-xs font-semibold text-teal-300 hover:text-teal-200 underline"
          >
            Edit contact in Settings
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-slate-700 bg-[#0E1116] px-4 py-2 text-sm font-semibold text-slate-200 hover:text-white"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
