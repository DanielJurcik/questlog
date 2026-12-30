import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerUser, testApp } from './helpers.ts';

test('live stream delivers household events to connected clients', async () => {
  const app = await testApp();
  const { headers } = await registerUser(app);
  const address = await app.listen({ host: '127.0.0.1', port: 0 });

  const controller = new AbortController();
  const res = await fetch(`${address}/api/stream`, { headers, signal: controller.signal });
  assert.equal(res.headers.get('content-type'), 'text/event-stream');
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();

  const task = (await app.inject({ method: 'POST', url: '/api/tasks', headers, payload: { title: 'Live' } })).json();
  await app.inject({ method: 'POST', url: `/api/tasks/${task.id}/complete`, headers });

  let received = '';
  while (!received.includes('"level_up"') && !received.includes('"xp_gained"')) {
    const { value, done } = await reader.read();
    if (done) break;
    received += value;
  }
  assert.ok(received.includes('"tasks_changed"'));
  assert.ok(received.includes('"task_completed"'));
  assert.ok(received.includes('"xp_gained"'));

  controller.abort();
  await app.close();
});

test('stream requires auth', async () => {
  const app = await testApp();
  const res = await app.inject({ url: '/api/stream' });
  assert.equal(res.statusCode, 401);
  await app.close();
});
