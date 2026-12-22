import { env } from '../config/env';

const EMAIL_INDEX = 'emails';

let esAvailable = false;

function buildRequest(path: string): { url: string; authHeader?: string } {
  const parsed = new URL(env.elasticsearchUrl);
  let authHeader: string | undefined;
  if (parsed.username || parsed.password) {
    const token = Buffer.from(
      `${decodeURIComponent(parsed.username)}:${decodeURIComponent(parsed.password)}`
    ).toString('base64');
    authHeader = `Basic ${token}`;
    parsed.username = '';
    parsed.password = '';
  }
  const base = parsed.toString().replace(/\/$/, '');
  return { url: `${base}${path}`, authHeader };
}

async function esRequest<T = unknown>(
  path: string,
  method: string,
  body?: unknown
): Promise<{ status: number; data: T | null }> {
  const { url, authHeader } = buildRequest(path);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (authHeader) {
    headers.Authorization = authHeader;
  }

  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  const data = text ? (JSON.parse(text) as T) : null;
  return { status: res.status, data };
}

export async function initElasticsearch(): Promise<void> {
  try {
    const head = await esRequest(`/${EMAIL_INDEX}`, 'HEAD');
    if (head.status === 404) {
      await esRequest(`/${EMAIL_INDEX}`, 'PUT', {
        mappings: {
          properties: {
            id: { type: 'keyword' },
            userId: { type: 'keyword' },
            senderEmail: { type: 'keyword' },
            recipientEmail: { type: 'text', fields: { raw: { type: 'keyword' } } },
            recipientName: { type: 'text' },
            subject: { type: 'text' },
            body: { type: 'text' },
            status: { type: 'keyword' },
            scheduledAt: { type: 'date' },
            sentAt: { type: 'date' },
            isStarred: { type: 'boolean' },
          },
        },
      });
    }
    esAvailable = head.status < 500;
  } catch {
    esAvailable = false;
  }
}

export interface EmailDoc {
  id: string;
  userId: string;
  senderEmail: string;
  recipientEmail: string;
  recipientName: string | null;
  subject: string;
  body: string;
  status: string;
  scheduledAt: string;
  sentAt: string | null;
  isStarred: boolean;
}

export async function indexEmailDoc(doc: EmailDoc): Promise<void> {
  try {
    const res = await esRequest(`/${EMAIL_INDEX}/_doc/${doc.id}?refresh=wait_for`, 'PUT', doc);
    esAvailable = res.status < 300;
  } catch {
    esAvailable = false;
  }
}

export async function deleteEmailDoc(id: string): Promise<void> {
  try {
    await esRequest(`/${EMAIL_INDEX}/_doc/${id}?refresh=wait_for`, 'DELETE');
  } catch {
    // ignore missing doc
  }
}

export async function searchEmailIds(
  userId: string,
  query: string,
  status?: string
): Promise<string[] | null> {
  if (!esAvailable) {
    try {
      const ping = await esRequest('/', 'GET');
      esAvailable = ping.status < 300;
    } catch {
      return null;
    }
  }

  try {
    const must: Array<Record<string, unknown>> = [{ term: { userId } }];
    if (status) {
      must.push({ term: { status } });
    }
    if (query.trim()) {
      must.push({
        multi_match: {
          query: query.trim(),
          fields: ['recipientEmail^2', 'recipientName^2', 'subject^2', 'body', 'senderEmail'],
          fuzziness: 'AUTO',
        },
      });
    }

    const res = await esRequest<{
      hits?: { hits?: Array<{ _id?: string }> };
    }>(`/${EMAIL_INDEX}/_search`, 'POST', {
      size: 200,
      query: { bool: { must } },
      _source: false,
    });

    if (res.status >= 300 || !res.data?.hits?.hits) return null;
    return res.data.hits.hits
      .map((hit) => hit._id)
      .filter((id): id is string => Boolean(id));
  } catch {
    return null;
  }
}
