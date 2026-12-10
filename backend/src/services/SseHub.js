export class SseHub {
  constructor() {
    this.clients = new Set();
  }

  getClientCount() {
    return this.clients.size;
  }

  addClient(req, res, initialPayload = {}) {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const heartbeat = setInterval(() => {
      try {
        res.write(': heartbeat\n\n');
      } catch {
        // Closed stream cleaned up on close event
      }
    }, 25000);
    heartbeat.unref?.();

    const client = { res, heartbeat };
    this.clients.add(client);

    res.write(
      `event: connected\ndata: ${JSON.stringify({
        connectedAt: new Date().toISOString(),
        ...initialPayload,
      })}\n\n`
    );

    req.on('close', () => {
      clearInterval(heartbeat);
      this.clients.delete(client);
    });
  }

  broadcast(eventName, data) {
    if (this.clients.size === 0) return;
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of Array.from(this.clients)) {
      try {
        client.res.write(frame);
      } catch {
        clearInterval(client.heartbeat);
        this.clients.delete(client);
      }
    }
  }
}
