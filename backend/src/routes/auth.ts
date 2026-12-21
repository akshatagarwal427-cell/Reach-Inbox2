import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env';
import { pool } from '../db/pool';
import { AUTH_COOKIE, requireAuth, signAuthToken, verifyAuthToken } from '../middleware/auth';
import {
  getSlackIntegration,
  removeSlackIntegration,
  saveSlackIntegration,
} from '../services/slack';

const router = Router();

const oauthClient = new OAuth2Client(
  env.googleClientId,
  env.googleClientSecret,
  env.googleCallbackUrl
);

const emailAuthSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
  name: z.string().min(1).optional(),
});

function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

router.post('/login', async (req: Request, res: Response) => {
  const parsed = emailAuthSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required' });
    return;
  }

  const { email, password, name } = parsed.data;
  const existing = await pool.query('SELECT * FROM users WHERE email = $1', [email.toLowerCase()]);

  let userRow = existing.rows[0];
  if (!userRow) {
    const hash = await bcrypt.hash(password, 10);
    const derivedName = name || email.split('@')[0].replace(/[._]/g, ' ');
    const created = await pool.query(
      `INSERT INTO users (email, name, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, email, name, avatar_url`,
      [email.toLowerCase(), derivedName, hash]
    );
    userRow = created.rows[0];
  } else {
    if (!userRow.password_hash) {
      res.status(401).json({ error: 'Please sign in with Google for this account' });
      return;
    }
    const valid = await bcrypt.compare(password, userRow.password_hash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }
  }

  const authUser = {
    id: userRow.id,
    email: userRow.email,
    name: userRow.name,
    avatarUrl: userRow.avatar_url || null,
  };
  const token = signAuthToken(authUser);
  setAuthCookie(res, token);
  res.json({ user: authUser, token });
});

router.get('/google', (_req: Request, res: Response) => {
  if (!env.googleClientId || env.googleClientId === 'your_google_client_id') {
    res.status(500).json({ error: 'GOOGLE_CLIENT_ID is not configured' });
    return;
  }
  const url = oauthClient.generateAuthUrl({
    access_type: 'offline',
    scope: ['openid', 'email', 'profile'],
    prompt: 'select_account',
  });
  res.redirect(url);
});

router.get('/google/callback', async (req: Request, res: Response) => {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  if (!code) {
    res.redirect(`${env.frontendUrl}/login?error=missing_code`);
    return;
  }

  try {
    const { tokens } = await oauthClient.getToken(code);
    if (!tokens.id_token) {
      res.redirect(`${env.frontendUrl}/login?error=missing_id_token`);
      return;
    }

    const ticket = await oauthClient.verifyIdToken({
      idToken: tokens.id_token,
      audience: env.googleClientId,
    });
    const payload = ticket.getPayload();
    if (!payload?.email) {
      res.redirect(`${env.frontendUrl}/login?error=missing_email`);
      return;
    }

    const result = await pool.query(
      `INSERT INTO users (email, name, avatar_url, google_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO UPDATE SET
         name = COALESCE(NULLIF(EXCLUDED.name, ''), users.name),
         avatar_url = COALESCE(EXCLUDED.avatar_url, users.avatar_url),
         google_id = COALESCE(EXCLUDED.google_id, users.google_id)
       RETURNING id, email, name, avatar_url`,
      [
        payload.email.toLowerCase(),
        payload.name || payload.email.split('@')[0],
        payload.picture || null,
        payload.sub,
      ]
    );

    const row = result.rows[0];
    const token = signAuthToken({
      id: row.id,
      email: row.email,
      name: row.name,
      avatarUrl: row.avatar_url || null,
    });

    setAuthCookie(res, token);
    res.redirect(`${env.frontendUrl}/dashboard?token=${encodeURIComponent(token)}`);
  } catch {
    res.redirect(`${env.frontendUrl}/login?error=oauth_failed`);
  }
});

router.get('/me', requireAuth, async (req: Request, res: Response) => {
  const slack = await getSlackIntegration(req.user!.id);
  res.json({
    user: req.user,
    slack: slack
      ? {
          connected: true,
          teamName: slack.team_name,
          channelName: slack.channel_name,
        }
      : { connected: false },
  });
});

router.post('/logout', (_req: Request, res: Response) => {
  res.clearCookie(AUTH_COOKIE);
  res.json({ ok: true });
});

router.get('/slack', (req: Request, res: Response) => {
  const token =
    (typeof req.query.token === 'string' ? req.query.token : '') ||
    req.cookies?.[AUTH_COOKIE];
  const user = token ? verifyAuthToken(token) : null;
  if (!user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  if (!env.slackClientId || env.slackClientId === 'your_slack_client_id') {
    res.status(500).json({ error: 'SLACK_CLIENT_ID is not configured' });
    return;
  }

  const state = jwt.sign({ userId: user.id }, env.jwtSecret, { expiresIn: '10m' });
  const params = new URLSearchParams({
    client_id: env.slackClientId,
    scope: 'incoming-webhook,chat:write',
    redirect_uri: env.slackRedirectUri,
    state,
  });

  res.redirect(`https://slack.com/oauth/v2/authorize?${params.toString()}`);
});

router.get('/slack/callback', async (req: Request, res: Response) => {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  if (!code || !state) {
    res.redirect(`${env.frontendUrl}/dashboard?slack=error`);
    return;
  }

  try {
    const decoded = jwt.verify(state, env.jwtSecret) as { userId: string };
    const body = new URLSearchParams({
      client_id: env.slackClientId,
      client_secret: env.slackClientSecret,
      code,
      redirect_uri: env.slackRedirectUri,
    });

    const response = await fetch('https://slack.com/api/oauth.v2.access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const data = (await response.json()) as {
      ok: boolean;
      access_token?: string;
      team?: { id: string; name: string };
      incoming_webhook?: { channel_id: string; channel: string; url: string };
    };

    if (!data.ok || !data.access_token || !data.team) {
      res.redirect(`${env.frontendUrl}/dashboard?slack=error`);
      return;
    }

    await saveSlackIntegration({
      userId: decoded.userId,
      teamId: data.team.id,
      teamName: data.team.name,
      accessToken: data.access_token,
      channelId: data.incoming_webhook?.channel_id,
      channelName: data.incoming_webhook?.channel,
      webhookUrl: data.incoming_webhook?.url,
    });

    res.redirect(`${env.frontendUrl}/dashboard?slack=connected`);
  } catch {
    res.redirect(`${env.frontendUrl}/dashboard?slack=error`);
  }
});

router.post('/slack/disconnect', requireAuth, async (req: Request, res: Response) => {
  await removeSlackIntegration(req.user!.id);
  res.json({ ok: true, connected: false });
});

export default router;
