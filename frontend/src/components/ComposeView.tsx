'use client';

import { ChangeEvent, KeyboardEvent, useRef, useState } from 'react';
import {
  AlignLeft,
  ArrowLeft,
  Bold,
  Clock,
  Indent,
  Italic,
  List,
  ListOrdered,
  Outdent,
  Paperclip,
  Quote,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import { SenderOption } from '@/types/email';

interface ComposeViewProps {
  senders: SenderOption[];
  defaultSender: string;
  onBack: () => void;
  onScheduled: (count: number) => void;
}

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

function toLocalInputValue(date: Date): string {
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
}

function getTomorrowAt(hour: number, minute = 0): Date {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(hour, minute, 0, 0);
  return d;
}

export function ComposeView({
  senders,
  defaultSender,
  onBack,
  onScheduled,
}: ComposeViewProps) {
  const [senderEmail, setSenderEmail] = useState(defaultSender);
  const [recipients, setRecipients] = useState<string[]>([]);
  const [recipientInput, setRecipientInput] = useState('');
  const [subject, setSubject] = useState('');
  const [delaySeconds, setDelaySeconds] = useState('02');
  const [hourlyLimit, setHourlyLimit] = useState('200');
  const [bodyHtml, setBodyHtml] = useState('');
  const [uploadedFileCount, setUploadedFileCount] = useState(0);

  const [sendLaterOpen, setSendLaterOpen] = useState(false);
  const [scheduledDateStr, setScheduledDateStr] = useState('');
  const [draftDateStr, setDraftDateStr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  function addRecipientsFromText(raw: string) {
    const matches = raw.match(EMAIL_REGEX) || [];
    if (matches.length === 0) return;
    setRecipients((prev) => {
      const set = new Set(prev);
      for (const m of matches) {
        set.add(m.toLowerCase());
      }
      return Array.from(set);
    });
  }

  function handleRecipientKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',' || e.key === ' ') {
      e.preventDefault();
      if (recipientInput.trim()) {
        addRecipientsFromText(recipientInput);
        setRecipientInput('');
      }
    } else if (e.key === 'Backspace' && !recipientInput && recipients.length > 0) {
      setRecipients((prev) => prev.slice(0, -1));
    }
  }

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const matches = text.match(EMAIL_REGEX) || [];
    if (matches.length === 0) {
      setError('No valid email addresses found in the uploaded file.');
      return;
    }
    setError('');
    addRecipientsFromText(text);
    setUploadedFileCount((c) => c + 1);
    e.target.value = '';
  }

  function execFormat(command: string) {
    editorRef.current?.focus();
    document.execCommand(command, false);
    setBodyHtml(editorRef.current?.innerHTML || '');
  }

  async function handleSubmit() {
    const finalRecipients = [...recipients];
    if (recipientInput.trim()) {
      const extra = recipientInput.match(EMAIL_REGEX) || [];
      for (const m of extra) {
        if (!finalRecipients.includes(m.toLowerCase())) {
          finalRecipients.push(m.toLowerCase());
        }
      }
    }

    const html = editorRef.current?.innerHTML?.trim() || bodyHtml.trim();
    if (finalRecipients.length === 0) {
      setError('Please add at least one recipient or upload a CSV/text list.');
      return;
    }
    if (!subject.trim()) {
      setError('Please enter a subject.');
      return;
    }
    if (!html) {
      setError('Please write an email body.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const res = await api.scheduleEmails({
        senderEmail,
        recipients: finalRecipients,
        subject: subject.trim(),
        body: html,
        startTime: scheduledDateStr ? new Date(scheduledDateStr).toISOString() : undefined,
        delayBetweenEmails: Math.max(0, Number(delaySeconds) || 0),
        hourlyLimit: Math.max(1, Number(hourlyLimit) || 200),
      });
      onScheduled(res.scheduledCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule emails');
    } finally {
      setSubmitting(false);
    }
  }

  const visibleChips = recipients.slice(0, 3);
  const extraCount = recipients.length - visibleChips.length;

  return (
    <div className="relative flex min-h-screen flex-col bg-white">
      <header className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to dashboard"
            className="rounded-lg p-1.5 text-gray-600 hover:bg-gray-100"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="text-[18px] font-semibold text-gray-900">Compose New Email</h1>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Upload recipient list"
            className="relative rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
          >
            <Paperclip className="h-4 w-4 text-[#16A34A]" />
            {uploadedFileCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#16A34A] text-[10px] font-semibold text-white">
                {uploadedFileCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setDraftDateStr(scheduledDateStr);
              setSendLaterOpen((o) => !o);
            }}
            aria-label="Schedule time"
            className="rounded-lg p-2 text-[#16A34A] hover:bg-[#ECFDF3]"
          >
            <Clock className="h-4 w-4" />
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="rounded-full border border-[#22C55E] px-5 py-1.5 text-[13px] font-medium text-[#16A34A] transition-colors hover:bg-[#ECFDF3] disabled:opacity-60"
          >
            {submitting
              ? 'Scheduling...'
              : scheduledDateStr
              ? 'Send Later'
              : 'Send'}
          </button>
        </div>
      </header>

      {sendLaterOpen && (
        <div className="absolute right-6 top-16 z-30 w-[300px] rounded-xl border border-gray-200 bg-white p-4 shadow-xl">
          <h2 className="mb-3 text-[14px] font-semibold text-gray-900">Send Later</h2>

          <div className="mb-3 border-b border-gray-100 pb-2">
            <label htmlFor="schedule-datetime" className="sr-only">
              Pick date &amp; time
            </label>
            <input
              id="schedule-datetime"
              type="datetime-local"
              value={draftDateStr}
              onChange={(e) => setDraftDateStr(e.target.value)}
              className="w-full text-[13px] text-gray-700 focus:outline-none"
            />
          </div>

          <div className="space-y-1 text-[13px] text-gray-600">
            {[
              { label: 'Tomorrow', date: getTomorrowAt(9, 0) },
              { label: 'Tomorrow, 10:00 AM', date: getTomorrowAt(10, 0) },
              { label: 'Tomorrow, 11:00 AM', date: getTomorrowAt(11, 0) },
              { label: 'Tomorrow, 3:00 PM', date: getTomorrowAt(15, 0) },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setDraftDateStr(toLocalInputValue(preset.date))}
                className="block w-full rounded-md px-2 py-1.5 text-left hover:bg-gray-50"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="mt-4 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setSendLaterOpen(false)}
              className="px-3 py-1.5 text-[13px] font-medium text-gray-600 hover:text-gray-900"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setScheduledDateStr(draftDateStr);
                setSendLaterOpen(false);
              }}
              className="rounded-full border border-[#22C55E] px-4 py-1 text-[13px] font-medium text-[#16A34A] hover:bg-[#ECFDF3]"
            >
              Done
            </button>
          </div>
        </div>
      )}

      <div className="mx-auto w-full max-w-[920px] flex-1 px-8 py-6">
        {error && (
          <div role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-2.5 text-[13px] text-red-700">
            {error}
          </div>
        )}

        <div className="space-y-4">
          <div className="flex items-center gap-6">
            <label htmlFor="from-sender" className="w-16 text-[13px] text-gray-500">
              From
            </label>
            <select
              id="from-sender"
              value={senderEmail}
              onChange={(e) => setSenderEmail(e.target.value)}
              className="rounded-lg bg-[#F4F5F7] px-3 py-1.5 text-[13px] font-medium text-gray-800 focus:outline-none"
            >
              {senders.map((s) => (
                <option key={s.email} value={s.email}>
                  {s.email}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-6 border-b border-gray-100 pb-3">
            <label htmlFor="to-input" className="w-16 text-[13px] text-gray-500">
              To
            </label>
            <div className="flex flex-1 flex-wrap items-center gap-1.5">
              {visibleChips.map((email) => (
                <span
                  key={email}
                  className="inline-flex items-center gap-1 rounded-full border border-[#22C55E] bg-[#F0FDF4] px-3 py-0.5 text-[12px] text-gray-800"
                >
                  <span>{email}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${email}`}
                    onClick={() =>
                      setRecipients((prev) => prev.filter((item) => item !== email))
                    }
                    className="text-gray-400 hover:text-gray-700"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              {extraCount > 0 && (
                <span className="rounded-full border border-[#22C55E] bg-[#F0FDF4] px-2.5 py-0.5 text-[12px] font-medium text-gray-700">
                  +{extraCount}
                </span>
              )}

              <input
                id="to-input"
                type="text"
                value={recipientInput}
                onChange={(e) => setRecipientInput(e.target.value)}
                onKeyDown={handleRecipientKeyDown}
                placeholder={recipients.length === 0 ? 'recipient@example.com' : ''}
                className="min-w-[160px] flex-1 text-[13px] text-gray-800 placeholder:text-gray-400 focus:outline-none"
              />
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex shrink-0 items-center gap-1.5 text-[13px] font-medium text-[#16A34A] hover:underline"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload List</span>
            </button>
          </div>

          {recipients.length > 0 && (
            <p className="pl-[88px] text-[11px] text-[#16A34A]">
              {recipients.length} email address{recipients.length === 1 ? '' : 'es'} detected
            </p>
          )}

          <div className="flex items-center gap-6 border-b border-gray-100 pb-3">
            <label htmlFor="subject-input" className="w-16 text-[13px] text-gray-500">
              Subject
            </label>
            <input
              id="subject-input"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject"
              className="flex-1 text-[13px] text-gray-800 placeholder:text-gray-400 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <div className="flex items-center gap-3">
              <label htmlFor="delay-input" className="text-[13px] text-gray-600">
                Delay between 2 emails
              </label>
              <input
                id="delay-input"
                type="text"
                inputMode="numeric"
                value={delaySeconds}
                onChange={(e) => setDelaySeconds(e.target.value.replace(/\D/g, ''))}
                className="w-14 rounded-md border border-gray-200 px-2 py-1 text-center text-[13px] text-gray-700 focus:border-[#22C55E] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-3">
              <label htmlFor="hourly-limit-input" className="text-[13px] text-gray-600">
                Hourly Limit
              </label>
              <input
                id="hourly-limit-input"
                type="text"
                inputMode="numeric"
                value={hourlyLimit}
                onChange={(e) => setHourlyLimit(e.target.value.replace(/\D/g, ''))}
                className="w-16 rounded-md border border-gray-200 px-2 py-1 text-center text-[13px] text-gray-700 focus:border-[#22C55E] focus:outline-none"
              />
            </div>

            {scheduledDateStr && (
              <span className="rounded-full bg-[#FFF3E0] px-3 py-1 text-[12px] font-medium text-[#D97706]">
                Scheduled: {new Date(scheduledDateStr).toLocaleString()}
              </span>
            )}
          </div>

          <div className="mt-4 rounded-xl bg-[#FAFAFA] p-4">
            <div className="mb-3 flex flex-wrap items-center gap-1 rounded-lg border border-gray-100 bg-white px-2.5 py-1.5 shadow-xs">
              <button type="button" onClick={() => execFormat('undo')} className="rounded p-1.5 text-gray-500 hover:bg-gray-100" aria-label="Undo">
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => execFormat('redo')} className="rounded p-1.5 text-gray-500 hover:bg-gray-100" aria-label="Redo">
                <Redo2 className="h-3.5 w-3.5" />
              </button>
              <span className="mx-1 h-4 w-px bg-gray-200" />
              <button type="button" onClick={() => execFormat('bold')} className="rounded p-1.5 text-gray-600 hover:bg-gray-100" aria-label="Bold">
                <Bold className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => execFormat('italic')} className="rounded p-1.5 text-gray-600 hover:bg-gray-100" aria-label="Italic">
                <Italic className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => execFormat('underline')} className="rounded p-1.5 text-gray-600 hover:bg-gray-100" aria-label="Underline">
                <Underline className="h-3.5 w-3.5" />
              </button>
              <span className="mx-1 h-4 w-px bg-gray-200" />
              <button type="button" onClick={() => execFormat('justifyLeft')} className="rounded p-1.5 text-gray-600 hover:bg-gray-100" aria-label="Align left">
                <AlignLeft className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => execFormat('insertOrderedList')} className="rounded p-1.5 text-gray-600 hover:bg-gray-100" aria-label="Ordered list">
                <ListOrdered className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => execFormat('insertUnorderedList')} className="rounded p-1.5 text-gray-600 hover:bg-gray-100" aria-label="Bullet list">
                <List className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => execFormat('outdent')} className="rounded p-1.5 text-gray-600 hover:bg-gray-100" aria-label="Outdent">
                <Outdent className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => execFormat('indent')} className="rounded p-1.5 text-gray-600 hover:bg-gray-100" aria-label="Indent">
                <Indent className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => execFormat('formatBlock')} className="rounded p-1.5 text-gray-600 hover:bg-gray-100" aria-label="Quote">
                <Quote className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => execFormat('strikeThrough')} className="rounded p-1.5 text-gray-600 hover:bg-gray-100" aria-label="Strikethrough">
                <Strikethrough className="h-3.5 w-3.5" />
              </button>
            </div>

            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              data-placeholder="Type Your Reply..."
              onInput={(e) => setBodyHtml(e.currentTarget.innerHTML)}
              className="editor-content min-h-[260px] text-[14px] leading-relaxed text-gray-800 focus:outline-none"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
