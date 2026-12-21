'use client';

import { useState } from 'react';
import { Clock, Filter, RotateCw, Search, Star } from 'lucide-react';
import { EmailItem } from '@/types/email';

interface EmailListProps {
  tab: 'scheduled' | 'sent';
  emails: EmailItem[];
  loading: boolean;
  searchQuery: string;
  starredOnly: boolean;
  onSearchChange: (value: string) => void;
  onStarredFilterChange: (value: boolean) => void;
  onRefresh: () => void;
  onSelectEmail: (email: EmailItem) => void;
  onToggleStar: (id: string) => void;
}

function formatScheduledBadge(iso: string): string {
  const date = new Date(iso);
  const weekday = date.toLocaleDateString('en-US', { weekday: 'short' });
  const time = date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
  return `${weekday} ${time}`;
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export function EmailList({
  tab,
  emails,
  loading,
  searchQuery,
  starredOnly,
  onSearchChange,
  onStarredFilterChange,
  onRefresh,
  onSelectEmail,
  onToggleStar,
}: EmailListProps) {
  const [filterOpen, setFilterOpen] = useState(false);

  return (
    <div className="flex flex-1 flex-col bg-white">
      <div className="flex items-center gap-3 px-6 py-4">
        <search className="flex-1 max-w-[680px]">
          <div className="flex items-center gap-2.5 rounded-full bg-[#F4F5F7] px-4 py-2">
            <Search className="h-4 w-4 text-gray-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search"
              aria-label="Search emails"
              className="w-full bg-transparent text-[13px] text-gray-800 placeholder:text-gray-400 focus:outline-none"
            />
          </div>
        </search>

        <div className="relative">
          <button
            type="button"
            onClick={() => setFilterOpen((p) => !p)}
            aria-label="Filter emails"
            className={`rounded-lg p-2 transition-colors hover:bg-gray-100 ${
              starredOnly ? 'text-[#16A34A]' : 'text-gray-400'
            }`}
          >
            <Filter className="h-4 w-4" />
          </button>

          {filterOpen && (
            <div className="absolute right-0 top-full z-20 mt-1 w-40 rounded-lg border border-gray-200 bg-white p-1 shadow-lg">
              <button
                type="button"
                onClick={() => {
                  onStarredFilterChange(false);
                  setFilterOpen(false);
                }}
                className={`block w-full rounded-md px-3 py-1.5 text-left text-[12px] ${
                  !starredOnly ? 'bg-[#ECFDF3] font-medium text-gray-900' : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                All emails
              </button>
              <button
                type="button"
                onClick={() => {
                  onStarredFilterChange(true);
                  setFilterOpen(false);
                }}
                className={`block w-full rounded-md px-3 py-1.5 text-left text-[12px] ${
                  starredOnly ? 'bg-[#ECFDF3] font-medium text-gray-900' : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                Starred only
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh emails"
          className="rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
        >
          <RotateCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-6">
        {loading && emails.length === 0 ? (
          <div className="space-y-3 py-6">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-12 animate-pulse rounded-lg bg-gray-100" />
            ))}
          </div>
        ) : emails.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <p className="text-[14px] font-medium text-gray-700">
              {tab === 'scheduled' ? 'No scheduled emails' : 'No sent emails yet'}
            </p>
            <p className="mt-1 text-[12px] text-gray-400">
              {tab === 'scheduled'
                ? 'Click Compose to schedule your next email campaign.'
                : 'Sent and failed deliveries will appear here.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100 border-t border-gray-100">
            {emails.map((email) => {
              const recipientLabel = email.recipient_name || email.recipient_email;
              const snippet = stripHtml(email.body);

              return (
                <div
                  key={email.id}
                  onClick={() => onSelectEmail(email)}
                  className="flex cursor-pointer items-center gap-4 py-3.5 transition-colors hover:bg-gray-50/70"
                >
                  <div className="w-[180px] shrink-0 truncate text-[13px] font-semibold text-gray-900">
                    To: {recipientLabel}
                  </div>

                  {email.status === 'scheduled' ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FFF3E0] px-2.5 py-0.5 text-[11px] font-medium text-[#D97706]">
                      <Clock className="h-3 w-3" />
                      {formatScheduledBadge(email.scheduled_at)}
                    </span>
                  ) : email.status === 'failed' ? (
                    <span className="inline-flex shrink-0 items-center rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-medium text-red-600">
                      Failed
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center rounded-full bg-[#F3F4F6] px-2.5 py-0.5 text-[11px] font-medium text-gray-600">
                      Sent
                    </span>
                  )}

                  <div className="min-w-0 flex-1 truncate text-[13px]">
                    <span className="font-semibold text-gray-900">{email.subject}</span>
                    {snippet && (
                      <span className="text-gray-400"> - {snippet}</span>
                    )}
                  </div>

                  <button
                    type="button"
                    aria-label={email.is_starred ? 'Unstar email' : 'Star email'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleStar(email.id);
                    }}
                    className="shrink-0 p-1 text-gray-300 transition-colors hover:text-amber-400"
                  >
                    <Star
                      className={`h-4 w-4 ${
                        email.is_starred ? 'fill-amber-400 text-amber-400' : ''
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
