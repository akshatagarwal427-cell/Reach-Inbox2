import { EmailCounts, EmailItem, SenderOption, SlackStatus, User } from '@/types/email';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

const TOKEN_STORAGE_KEY = 'reachinbox_token';

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
}

export function clearStoredToken(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(TOKEN_STORAGE_KEY);
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed (${res.status})`);
  }

  return res.json() as Promise<T>;
}

export const api = {
  loginWithEmail(email: string, password: string) {
    return apiFetch<{ user: User; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },
  getMe() {
    return apiFetch<{ user: User; slack: SlackStatus }>('/api/auth/me');
  },
  logout() {
    return apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },
  disconnectSlack() {
    return apiFetch<{ ok: boolean; connected: boolean }>('/api/auth/slack/disconnect', {
      method: 'POST',
    });
  },
  getSenders() {
    return apiFetch<{ senders: SenderOption[] }>('/api/senders');
  },
  getEmails(params: {
    status: 'scheduled' | 'sent';
    search?: string;
    starred?: boolean;
    sender?: string;
  }) {
    const qs = new URLSearchParams({ status: params.status });
    if (params.search) qs.set('search', params.search);
    if (params.starred) qs.set('starred', 'true');
    if (params.sender) qs.set('sender', params.sender);
    return apiFetch<{ emails: EmailItem[]; counts: EmailCounts }>(`/api/emails?${qs.toString()}`);
  },
  scheduleEmails(payload: {
    senderEmail: string;
    recipients: string[];
    subject: string;
    body: string;
    startTime?: string;
    delayBetweenEmails: number;
    hourlyLimit: number;
  }) {
    return apiFetch<{ scheduledCount: number; emails: EmailItem[] }>('/api/emails/schedule', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  toggleStar(id: string) {
    return apiFetch<{ email: EmailItem }>(`/api/emails/${id}/star`, {
      method: 'PATCH',
    });
  },
  deleteEmail(id: string) {
    return apiFetch<{ ok: boolean }>(`/api/emails/${id}`, {
      method: 'DELETE',
    });
  },
};
