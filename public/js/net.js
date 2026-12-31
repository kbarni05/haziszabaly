/**
 * Automatikusan újracsatlakozó WebSocket kliens (mobil háttérbe küldés / Wi-Fi bukkanó ellen).
 */
export class GameNet {
  constructor(handlers) {
    this.handlers = handlers;
    this.ws = null;
    this.reconnectMs = 700;
    this.closedIntentionally = false;
    this.queue = [];
    this.connected = false;
  }

  connect() {
    this.closedIntentionally = false;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.addEventListener('open', () => {
      this.connected = true;
      this.reconnectMs = 700;
      while (this.queue.length > 0 && ws.readyState === 1) {
        ws.send(JSON.stringify(this.queue.shift()));
      }
      if (this.handlers.onOpen) this.handlers.onOpen();
    });

    ws.addEventListener('message', (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (this.handlers.onMessage) this.handlers.onMessage(msg);
    });

    ws.addEventListener('close', () => {
      const wasConnected = this.connected;
      this.connected = false;
      if (this.handlers.onClose) this.handlers.onClose(wasConnected);
      if (!this.closedIntentionally) {
        setTimeout(() => this.connect(), this.reconnectMs);
        this.reconnectMs = Math.min(this.reconnectMs * 1.5, 4000);
      }
    });

    ws.addEventListener('error', () => {
      try {
        ws.close();
      } catch {}
    });
  }

  send(obj) {
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(JSON.stringify(obj));
    } else {
      this.queue.push(obj);
    }
  }
}
