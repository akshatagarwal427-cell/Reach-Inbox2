'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ComposeView } from '@/components/ComposeView';
import { EmailDetail } from '@/components/EmailDetail';
import { EmailList } from '@/components/EmailList';
import { Sidebar } from '@/components/Sidebar';
import { api, clearStoredToken, setStoredToken } from '@/lib/api';
import { EmailCounts, EmailItem, SenderOption, SlackStatus, User } from '@/types/email';

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [slack, setSlack] = useState<SlackStatus>({ connected: false });
  const [senders, setSenders] = useState<SenderOption[]>([]);
  const [activeTab, setActiveTab] = useState<'scheduled' | 'sent'>('scheduled');
  const [view, setView] = useState<'list' | 'compose' | 'detail'>('list');
  const [selectedEmail, setSelectedEmail] = useState<EmailItem | null>(null);

  const [emails, setEmails] = useState<EmailItem[]>([]);
  const [counts, setCounts] = useState<EmailCounts>({ scheduled: 0, sent: 0 });
  const [loadingList, setLoadingList] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [starredOnly, setStarredOnly] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }, []);

  const fetchEmails = useCallback(
    async (tab: 'scheduled' | 'sent', search: string, starred: boolean) => {
      setLoadingList(true);
      try {
        const res = await api.getEmails({
          status: tab,
          search: search || undefined,
          starred: starred || undefined,
        });
        setEmails(res.emails);
        setCounts(res.counts);
      } catch {
        // handled by auth redirect if 401
      } finally {
        setLoadingList(false);
      }
    },
    []
  );

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tokenParam = params.get('token');
      const slackParam = params.get('slack');
      if (tokenParam) {
        setStoredToken(tokenParam);
      }
      if (slackParam === 'connected') {
        showToast('Slack workspace connected for rate-limit alerts.');
      } else if (slackParam === 'error') {
        showToast('Slack connection failed. Please try again.');
      }
      if (tokenParam || slackParam) {
        window.history.replaceState({}, '', '/dashboard');
      }
    }

    async function init() {
      try {
        const [meRes, sendersRes] = await Promise.all([api.getMe(), api.getSenders()]);
        setUser(meRes.user);
        setSlack(meRes.slack);
        setSenders(sendersRes.senders);
      } catch {
        clearStoredToken();
        router.replace('/login');
      }
    }
    init();
  }, [router, showToast]);

  useEffect(() => {
    if (!user) return;
    const timer = setTimeout(() => {
      fetchEmails(activeTab, searchQuery, starredOnly);
    }, 200);
    return () => clearTimeout(timer);
  }, [user, activeTab, searchQuery, starredOnly, fetchEmails]);

  async function handleLogout() {
    await api.logout().catch(() => {});
    clearStoredToken();
    router.replace('/login');
  }

  async function handleDisconnectSlack() {
    await api.disconnectSlack();
    setSlack({ connected: false });
    showToast('Slack disconnected.');
  }

  async function handleToggleStar(id: string) {
    const res = await api.toggleStar(id);
    setEmails((prev) => prev.map((e) => (e.id === id ? res.email : e)));
    if (selectedEmail?.id === id) {
      setSelectedEmail(res.email);
    }
  }

  async function handleDeleteEmail(id: string) {
    await api.deleteEmail(id);
    setView('list');
    setSelectedEmail(null);
    showToast('Email removed.');
    fetchEmails(activeTab, searchQuery, starredOnly);
  }

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#00A83F] border-t-transparent" />
      </div>
    );
  }

  if (view === 'compose') {
    return (
      <ComposeView
        senders={senders.length > 0 ? senders : [{ email: user.email, name: user.name }]}
        defaultSender={senders[0]?.email || user.email}
        onBack={() => setView('list')}
        onScheduled={(count) => {
          setView('list');
          setActiveTab('scheduled');
          showToast(`Scheduled ${count} email${count === 1 ? '' : 's'}.`);
          fetchEmails('scheduled', searchQuery, starredOnly);
        }}
      />
    );
  }

  return (
    <div className="flex min-h-screen bg-white">
      <Sidebar
        user={user}
        slack={slack}
        activeTab={activeTab}
        counts={counts}
        onTabChange={(tab) => {
          setActiveTab(tab);
          setView('list');
          setSelectedEmail(null);
        }}
        onCompose={() => setView('compose')}
        onLogout={handleLogout}
        onDisconnectSlack={handleDisconnectSlack}
      />

      {view === 'detail' && selectedEmail ? (
        <EmailDetail
          email={selectedEmail}
          user={user}
          onBack={() => {
            setView('list');
            setSelectedEmail(null);
          }}
          onToggleStar={handleToggleStar}
          onDelete={handleDeleteEmail}
        />
      ) : (
        <EmailList
          tab={activeTab}
          emails={emails}
          loading={loadingList}
          searchQuery={searchQuery}
          starredOnly={starredOnly}
          onSearchChange={setSearchQuery}
          onStarredFilterChange={setStarredOnly}
          onRefresh={() => fetchEmails(activeTab, searchQuery, starredOnly)}
          onSelectEmail={(email) => {
            setSelectedEmail(email);
            setView('detail');
          }}
          onToggleStar={handleToggleStar}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 rounded-lg bg-gray-900 px-4 py-2.5 text-[13px] font-medium text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
