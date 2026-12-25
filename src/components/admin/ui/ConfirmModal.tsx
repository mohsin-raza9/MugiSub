'use client';

import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel: () => void;
  isLoading?: boolean;
  error?: string | null;
}

export default function ConfirmModal({
  isOpen,
  title,
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  onConfirm,
  onCancel,
  isLoading = false,
  error,
}: ConfirmModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2B223A]/55 p-4 backdrop-blur-sm">
      <div className="flex w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#E6DDD2] bg-[#FFFDF9] shadow-[0_24px_80px_rgba(43,34,58,.25)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#44334D] bg-[#2B223A] px-4 py-3 text-xs font-bold uppercase tracking-wide text-[#FFFDF9]">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="text-[#FF8178]" />
            <span>{title}</span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isLoading}
            aria-label="Close confirmation"
            className="grid size-8 place-items-center rounded-lg text-white/75 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="bg-[#FFFDF9] p-5">
          <p className="text-sm leading-relaxed text-[#554A5E]">{message}</p>
          {error && <p role="alert" className="mt-3 rounded-lg border border-[#E7C8C3] bg-[#FFF0ED] px-3 py-2 text-xs font-sans font-medium leading-5 text-[#873F39]">{error}</p>}
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse gap-2 border-t border-[#E6DDD2] bg-[#FCFAF6] px-5 py-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            disabled={isLoading}
            className="min-h-10 rounded-xl border border-[#DED4C8] bg-white px-4 text-sm font-semibold text-[#554A5E] transition-colors hover:bg-[#F1EBE2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF665B] disabled:opacity-50 sm:min-w-28"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isLoading}
            className="min-h-10 rounded-xl bg-[#A34E49] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#873F39] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF665B] disabled:opacity-50 sm:min-w-28"
          >
            {isLoading ? 'Processing...' : confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
