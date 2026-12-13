export async function run(ctx) {
  const { test, tokens } = ctx;

  await test('sse.connect · opens /api/events via ticket and receives hello', async () => {
    const ticketRes = await ctx.fetch('/api/events/ticket', {
      method: 'POST',
      token: tokens.admin,
    });
    ctx.assertStatus(ticketRes, 200);
    const ticket = ticketRes.body?.ticket;
    ctx.expect(typeof ticket === 'string' && ticket.length > 0, 'missing SSE ticket');

    const url = `${ctx.baseUrl}/api/events?ticket=${encodeURIComponent(ticket)}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    let res;
    try {
      res = await fetch(url, { signal: controller.signal });
    } catch (err) {
      clearTimeout(timeout);
      throw new Error(`SSE connect failed: ${err?.message || err}`, { cause: err });
    }

    if (res.status !== 200) {
      clearTimeout(timeout);
      throw new Error(`SSE returned HTTP ${res.status}`);
    }

    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('text/event-stream')) {
      clearTimeout(timeout);
      throw new Error(`unexpected content-type: ${ct}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let gotHello = false;

    try {
      for (let i = 0; i < 5 && !gotHello; i++) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        if (buffer.includes('event: hello')) {
          gotHello = true;
          break;
        }
      }
    } finally {
      clearTimeout(timeout);
      try { await reader.cancel(); } catch { }
      try { controller.abort(); } catch { }
    }

    if (!gotHello) {
      throw new Error(`did not receive hello event. buffer=${buffer.slice(0, 200)}`);
    }
  });
}