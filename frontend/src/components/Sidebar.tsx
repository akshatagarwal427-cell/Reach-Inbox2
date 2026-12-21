'use client';

import { useEffect, useRef, useState } from 'react';
import { Activity, Bell, ChevronDown, Clock, LogOut, Send } from 'lucide-react';
import { API_BASE_URL, getStoredToken } from '@/lib/api';
import { EmailCounts, SlackStatus, User } from '@/types/email';
import { OngLogo } from './OngLogo';

interface SidebarProps {
  user: User;
  slack: SlackStatus;
  activeTab: 'scheduled' | 'sent';
  counts: EmailCounts;
  onTabChange: (tab: 'scheduled' | 'sent') => void;
  onCompose: () => void;
  onLogout: () => void;
  onDisconnectSlack: () => void;
}

export function Sidebar({
  user,
  slack,
  activeTab,
  counts,
  onTabChange,
  onCompose,
  onLogout,
  onDisconnectSlack,
}: SidebarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const initials = user.name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const token = getStoredToken();
  const slackConnectUrl = `${API_BASE_URL}/api/auth/slack${token ? `?token=${encodeURIComponent(token)}` : ''}`;

  return (
    <aside className="flex w-[248px] shrink-0 flex-col border-r border-gray-100 bg-white px-4 py-5">
      <div className="mb-5 px-1">
        <OngLogo />
      </div>

      <div className="relative" ref={menuRef}>
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          className="flex w-full items-center justify-between rounded-xl bg-[#F7F8FA] p-2.5 text-left transition-colors hover:bg-gray-100"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.name}
                className="h-9 w-9 shrink-0 rounded-full object-cover"
              />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#00A83F] text-xs font-semibold text-white">
                {initials}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-gray-900">{user.name}</p>
              <p className="truncate text-[11px] text-gray-400">{user.email}</p>
            </div>
          </div>
          <ChevronDown className="ml-1 h-4 w-4 shrink-0 text-gray-400" />
        </button>

        {menuOpen && (
          <div className="absolute left-0 right-0 top-full z-20 mt-1.5 rounded-xl border border-gray-200 bg-white p-1.5 shadow-lg">
            {slack.connected ? (
              <div className="border-b border-gray-100 px-2.5 py-2">
                <p className="text-[11px] font-medium text-[#16A34A]">
                  Slack connected{slack.teamName ? `: ${slack.teamName}` : ''}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onDisconnectSlack();
                  }}
                  className="mt-1 text-[12px] text-red-600 hover:underline"
                >
                  Disconnect Slack
                </button>
              </div>
            ) : (
              <a
                href={slackConnectUrl}
                className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] font-medium text-gray-700 hover:bg-gray-50"
              >
                <Bell className="h-3.5 w-3.5 text-[#16A34A]" />
                <span>Connect Slack</span>
              </a>
            )}

            <a
              href={`${API_BASE_URL}/admin/queues`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] font-medium text-gray-700 hover:bg-gray-50"
            >
              <Activity className="h-3.5 w-3.5 text-gray-500" />
              <span>BullMQ Dashboard</span>
            </a>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onLogout();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] font-medium text-red-600 hover:bg-red-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Logout</span>
            </button>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onCompose}
        className="mt-4 w-full rounded-full border border-[#22C55E] py-2 text-[13px] font-medium text-[#16A34A] transition-colors hover:bg-[#ECFDF3]"
      >
        Compose
      </button>

      <div className="mt-6">
        <p className="mb-2 px-2 text-[10px] font-semibold tracking-wider text-gray-400 uppercase">
          CORE
        </p>

        <nav className="space-y-1">
          <button
            type="button"
            onClick={() => onTabChange('scheduled')}
            className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-[13px] transition-colors ${
              activeTab === 'scheduled'
                ? 'bg-[#ECFDF3] font-semibold text-gray-900'
                : 'text-gray-600 hover:bg-gray-50'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Clock className="h-4 w-4 text-gray-500" />
              <span>Scheduled</span>
            </span>
            <span className="text-[12px] text-gray-500">{counts.scheduled}</span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange('sent')}
            className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-[13px] transition-colors ${
              activeTab === 'sent'
                ? 'bg-[#ECFDF3] font-semibold text-gray-900'
                : 'text-gray-600 hover:bg-gray-50'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Send className="h-4 w-4 text-gray-500" />
              <span>Sent</span>
            </span>
            <span className="text-[12px] text-gray-500">{counts.sent}</span>
          </button>
        </nav>
      </div>
    </aside>
  );
}
