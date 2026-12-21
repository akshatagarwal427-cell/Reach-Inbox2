import { Client } from '@elastic/elasticsearch';
import { env } from '../config/env';

const EMAIL_INDEX = 'emails';

export const esClient = new Client({
  node: env.elasticsearchUrl,
});

let esAvailable = false;

export async function initElasticsearch(): Promise<void> {
  try {
    const exists = await esClient.indices.exists({ index: EMAIL_INDEX });
    if (!exists) {
      await esClient.indices.create({
        index: EMAIL_INDEX,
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
    esAvailable = true;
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
    await esClient.index({
      index: EMAIL_INDEX,
      id: doc.id,
      document: doc,
      refresh: 'wait_for',
    });
    esAvailable = true;
  } catch {
    esAvailable = false;
  }
}

export async function deleteEmailDoc(id: string): Promise<void> {
  try {
    await esClient.delete({
      index: EMAIL_INDEX,
      id,
      refresh: 'wait_for',
    });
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
      await esClient.ping();
      esAvailable = true;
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

    const res = await esClient.search({
      index: EMAIL_INDEX,
      size: 200,
      query: { bool: { must } },
      _source: false,
    });

    return res.hits.hits.map((hit) => hit._id).filter((id): id is string => Boolean(id));
  } catch {
    return null;
  }
}
