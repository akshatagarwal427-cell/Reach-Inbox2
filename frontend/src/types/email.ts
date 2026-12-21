export interface User {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}

export interface SlackStatus {
  connected: boolean;
  teamName?: string;
  channelName?: string;
}

export interface SenderOption {
  email: string;
  name: string;
}

export type EmailStatus = 'scheduled' | 'sending' | 'sent' | 'failed';

export interface EmailItem {
  id: string;
  user_id: string;
  sender_email: string;
  recipient_email: string;
  recipient_name: string | null;
  subject: string;
  body: string;
  status: EmailStatus;
  scheduled_at: string;
  sent_at: string | null;
  delay_between_ms: number;
  hourly_limit: number;
  is_starred: boolean;
  message_id: string | null;
  preview_url: string | null;
  error_message: string | null;
  created_at: string;
}

export interface EmailCounts {
  scheduled: number;
  sent: number;
}
