import { connection } from 'next/server';

export async function GET() {
  // Opt out of prerendering so `time` is the request time.
  await connection();
  return Response.json({
    status: 'ok',
    time: new Date().toISOString(),
    env: process.env.VERCEL_ENV ?? 'local',
  });
}
