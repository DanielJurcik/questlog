import type { FastifyInstance } from 'fastify';
import { subscribe } from '../events.ts';

/**
 * Server-Sent Events stream of everything happening in the household
 * (gamification events plus "something changed, refetch" hints).
 * Clients read it with fetch() so they can send the Authorization header.
 */
export async function streamRoutes(app: FastifyInstance) {
  app.get('/stream', { onRequest: app.authenticate, schema: { tags: ['realtime'] } }, (req, reply) => {
    reply.hijack();
    reply.raw.writeHead(200, {
      ...(reply.getHeaders() as Record<string, string>),
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    reply.raw.write(': connected\n\n');

    const unsubscribe = subscribe(req.householdId, (event) => reply.raw.write(`data: ${JSON.stringify(event)}\n\n`));
    const heartbeat = setInterval(() => reply.raw.write(': ping\n\n'), 25_000);
    req.raw.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });
}
