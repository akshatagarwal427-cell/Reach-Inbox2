'use client';

import { ArrowLeft, ExternalLink, Star, Trash2 } from 'lucide-react';
import { EmailItem, User } from '@/types/email';

interface EmailDetailProps {
  email: EmailItem;
  user: User;
  onBack: () => void;
  onToggleStar: (id: string) => void;
  onDelete: (id: string) => void;
}

export function EmailDetail({
  email,
  user,
  onBack,
  onToggleStar,
  onDelete,
}: EmailDetailProps) {
  const senderInitial = email.sender_email.charAt(0).toUpperCase() || 'S';
  const displayDate = new Date(email.sent_at || email.scheduled_at).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });

  return (
    <div className="flex flex-1 flex-col bg-white">
      <header className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to list"
            className="rounded-lg p-1.5 text-gray-600 hover:bg-gray-100"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="truncate text-[18px] font-semibold text-gray-900">{email.subject}</h1>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onToggleStar(email.id)}
            aria-label={email.is_starred ? 'Unstar' : 'Star'}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"
          >
            <Star
              className={`h-4 w-4 ${
                email.is_starred ? 'fill-amber-400 text-amber-400' : ''
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => onDelete(email.id)}
            aria-label="Delete email"
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-red-600"
          >
            <Trash2 className="h-4 w-4" />
          </button>

          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.name}
              className="h-8 w-8 rounded-full object-cover"
            />
          ) : (
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-200 text-xs font-semibold text-gray-700">
              {user.name.charAt(0).toUpperCase()}
            </div>
          )}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-8 py-6">
        <div className="max-w-3xl">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#00A83F] text-sm font-semibold text-white">
                {senderInitial}
              </div>
              <div>
                <div className="flex items-center gap-2 text-[13px]">
                  <span className="font-semibold text-gray-900">
                    {email.sender_email.split('@')[0]}
                  </span>
                  <span className="text-gray-400">&lt;{email.sender_email}&gt;</span>
                </div>
                <p className="text-[12px] text-gray-500">to {email.recipient_email}</p>
              </div>
            </div>

            <div className="text-right">
              <p className="text-[12px] text-gray-400">{displayDate}</p>
              {email.preview_url && (
                <a
                  href={email.preview_url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#16A34A] hover:underline"
                >
                  <span>Ethereal Preview</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>

          {email.error_message && (
            <div className="mt-4 rounded-lg bg-red-50 px-4 py-2.5 text-[13px] text-red-700">
              Delivery failed: {email.error_message}
            </div>
          )}

          <div
            className="mt-6 space-y-3 text-[14px] leading-relaxed text-gray-800"
            dangerouslySetInnerHTML={{ __html: email.body }}
          />
        </div>
      </div>
    </div>
  );
}
