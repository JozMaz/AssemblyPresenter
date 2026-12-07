const ENDPOINT = "wss://stt-rt.soniox.com/transcribe-websocket";
const BUFFER_LIMIT = 16000 * 2 * 8;
const KEEPALIVE_MS = 8000;
const RETRY_MS = [300, 1000, 2000, 5000, 10000];

export const BOOK_TERMS = [
  "Mojżeszowa", "Księga Rodzaju", "Księga Wyjścia", "Księga Kapłańska", "Księga Liczb",
  "Powtórzonego Prawa", "Jozuego", "Sędziów", "Rut", "Samuela", "Królewska", "Kronik",
  "Ezdrasza", "Nehemiasza", "Estery", "Hioba", "Psalm", "Przypowieści Salomona",
  "Kaznodziei Salomona", "Pieśń nad Pieśniami", "Izajasza", "Jeremiasza", "Treny",
  "Ezechiela", "Daniela", "Ozeasza", "Joela", "Amosa", "Abdiasza", "Jonasza", "Micheasza",
  "Nahuma", "Habakuka", "Sofoniasza", "Aggeusza", "Zachariasza", "Malachiasza",
  "Ewangelia Mateusza", "Ewangelia Marka", "Ewangelia Łukasza", "Ewangelia Jana",
  "Dzieje Apostolskie", "List do Rzymian", "Koryntian", "Galacjan", "Efezjan", "Filipian",
  "Kolosan", "Tesaloniczan", "Tymoteusza", "Tytusa", "Filemona", "Hebrajczyków", "Jakuba",
  "Piotra", "Judy", "Objawienie Jana", "rozdział", "werset",
];

export const MESSAGE_TERMS = [
  "William Branham", "brat Branham", "Poselstwo", "Duch Święty", "Pan Jezus Chrystus",
  "Słowo", "Oblubienica", "pieczęcie", "wiek Kościoła", "Laodycea", "Eliasz", "Arka",
];

export function sonioxConfig({ model = "stt-rt-v6", extraTerms = [] } = {}) {
  return {
    model,
    audio_format: "pcm_s16le",
    sample_rate: 16000,
    num_channels: 1,
    language_hints: ["pl"],
    context: {
      general: [
        { key: "domain", value: "kazanie chrześcijańskie" },
        { key: "topic", value: "Biblia, Poselstwo czasu końca, William Branham" },
        { key: "language", value: "polski" },
      ],
      terms: [...BOOK_TERMS, ...MESSAGE_TERMS, ...extraTerms],
    },
  };
}

export class SonioxStream {
  constructor({ getKey, config, onTokens, onStatus, log = () => {} }) {
    this.getKey = getKey;
    this.config = config;
    this.onTokens = onTokens;
    this.onStatus = onStatus;
    this.log = log;
    this.ws = null;
    this.ready = false;
    this.running = false;
    this.queue = [];
    this.queued = 0;
    this.attempt = 0;
    this.lastSend = 0;
    this.keepalive = null;
    this.retryTimer = null;
    this.pushedBytes = 0;
    this.baseMs = 0;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.attempt = 0;
    this.keepalive = setInterval(() => this.ping(), KEEPALIVE_MS / 2);
    void this.connect();
  }

  async connect() {
    if (!this.running) return;
    this.onStatus({ state: "connecting", attempt: this.attempt });
    let key;
    try {
      key = await this.getKey();
    } catch (err) {
      this.fail(`key: ${err.message}`, true);
      return;
    }
    if (!this.running) return;
    let ws;
    try {
      ws = new WebSocket(ENDPOINT, ["soniox-api-key", key]);
    } catch (err) {
      this.fail(`socket: ${err.message}`, true);
      return;
    }
    ws.binaryType = "arraybuffer";
    this.ws = ws;
    ws.onopen = () => {
      if (ws !== this.ws) return;
      ws.send(JSON.stringify(this.config));
      this.baseMs = Math.round((this.pushedBytes - this.queued) / 32);
      this.ready = true;
      this.attempt = 0;
      this.flush();
      this.onStatus({ state: "listening" });
    };
    ws.onmessage = (event) => {
      if (ws !== this.ws) return;
      let data;
      try {
        data = JSON.parse(typeof event.data === "string" ? event.data : Buffer.from(event.data).toString("utf8"));
      } catch {
        return;
      }
      if (data.error_code) {
        this.log(`soniox error ${data.error_code} ${data.error_type}: ${data.error_message}`);
        const permanent = data.error_code === 401 || data.error_code === 402 || data.error_type === "invalid_request";
        this.fail(`${data.error_type || data.error_code}`, !permanent);
        return;
      }
      if (data.tokens?.length) this.onTokens(data.tokens, this.baseMs);
      if (data.finished && this.running) this.reconnect();
    };
    ws.onclose = () => {
      if (ws !== this.ws) return;
      this.ready = false;
      if (this.running) this.reconnect();
    };
    ws.onerror = () => {};
  }

  reconnect() {
    this.ready = false;
    const ws = this.ws;
    this.ws = null;
    try {
      ws?.close();
    } catch {}
    if (!this.running || this.retryTimer) return;
    const delay = RETRY_MS[Math.min(this.attempt, RETRY_MS.length - 1)];
    this.attempt++;
    this.onStatus({ state: "reconnecting", attempt: this.attempt });
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.connect();
    }, delay);
  }

  fail(reason, retry) {
    this.log(`soniox stream: ${reason}`);
    if (retry) {
      this.reconnect();
      return;
    }
    this.stop();
    this.onStatus({ state: "error", reason });
  }

  push(chunk) {
    if (!this.running) return;
    this.pushedBytes += chunk.byteLength;
    if (this.ready && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(chunk);
      this.lastSend = Date.now();
      return;
    }
    this.queue.push(chunk);
    this.queued += chunk.byteLength;
    while (this.queued > BUFFER_LIMIT && this.queue.length > 1) {
      this.queued -= this.queue.shift().byteLength;
    }
  }

  flush() {
    const ws = this.ws;
    while (this.queue.length && ws?.readyState === WebSocket.OPEN) {
      ws.send(this.queue.shift());
    }
    this.queued = 0;
    this.queue = [];
    this.lastSend = Date.now();
  }

  ping() {
    if (!this.ready || this.ws?.readyState !== WebSocket.OPEN) return;
    if (Date.now() - this.lastSend < KEEPALIVE_MS) return;
    this.ws.send(JSON.stringify({ type: "keepalive" }));
    this.lastSend = Date.now();
  }

  stop() {
    this.running = false;
    clearInterval(this.keepalive);
    clearTimeout(this.retryTimer);
    this.retryTimer = null;
    const ws = this.ws;
    this.ws = null;
    this.ready = false;
    this.queue = [];
    this.queued = 0;
    if (!ws) return;
    try {
      if (ws.readyState === WebSocket.OPEN) ws.send("");
      setTimeout(() => {
        try {
          ws.close();
        } catch {}
      }, 1500);
    } catch {}
  }
}
