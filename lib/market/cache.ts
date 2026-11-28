import { getCache } from '@vercel/functions';

// Vercel Runtime Cache in deployments, in-memory cache locally.
// Many students asking the same question within a minute share one upstream call,
// which keeps us under Yahoo's and Finnhub's rate limits.
const cache = getCache({ namespace: 'market' });

export async function cached<T>(
  key: string,
  ttlSeconds: number,
  load: () => Promise<T>,
): Promise<T> {
  try {
    const hit = await cache.get(key);
    if (hit != null) return hit as T;
  } catch (error) {
    console.warn('cache get failed', key, error);
  }

  const value = await load();

  try {
    await cache.set(key, value, {
      ttl: ttlSeconds,
      tags: ['market'],
      name: key.split(':')[0],
    });
  } catch (error) {
    console.warn('cache set failed', key, error);
  }

  return value;
}
