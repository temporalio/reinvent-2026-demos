/** Copies captures only to a station supervisor that explicitly advertises support. */
export class PhotoReviewArchive {
  readonly available: Promise<boolean>;
  private copies = new Map<string, Promise<boolean>>();
  private current: string | null = null;
  private enabled = false;
  private request: typeof fetch;
  private notify: (message: string) => void;
  constructor(request: typeof fetch = (input, init) => fetch(input, init), notify: (message: string) => void = () => {}) {
    this.request = request;
    this.notify = notify;
    this.available = this.request('/station-photos/status', {signal: AbortSignal.timeout(5000)})
      .then(r => r.ok ? r.json() : null)
      .then(s => this.enabled = s?.managed === true && s?.photo_archive === true)
      .catch(() => false);
    void this.available.then(() => { if (!this.current) this.disclose(); });
  }
  private disclose(): void {
    this.notify(this.enabled ? 'This booth keeps your original photo and finished strip locally for staff review.' : '');
  }
  reset(): void { if (this.current) this.copies.delete(this.current); this.current = null; this.disclose(); }
  private message(id: string, message: string): void { if (this.current === id) this.notify(message); }
  private async post(path: string, body: BodyInit, contentType: string, keepalive = false): Promise<boolean> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await this.request(path, {method:'POST', body, keepalive,
          headers:{'Content-Type':contentType,'X-Station-Archive':'1'}, signal:AbortSignal.timeout(15000)});
        if (r.ok) return true;
        if (r.status < 500) return false;
      } catch { /* A repeated request is idempotent on the station. */ }
    }
    return false;
  }
  capture(data: string, now = new Date()): string {
    const date = [now.getFullYear(), String(now.getMonth()+1).padStart(2,'0'), String(now.getDate()).padStart(2,'0')].join('-');
    const id = `${date}-${crypto.randomUUID()}`;
    if (this.current) this.copies.delete(this.current);
    this.current = id;
    const copy = this.available.then(async enabled => {
      if (!enabled) return false;
      let saved = false;
      try {
        const bytes = Uint8Array.from(atob(data.split(',')[1]), c => c.charCodeAt(0));
        saved = await this.post(`/station-photos/${id}/original`, new Blob([bytes],{type:'image/jpeg'}), 'image/jpeg');
      } catch { /* Keep generation available if a local copy fails. */ }
      this.message(id, saved ? 'Original photo saved locally for staff review.' : 'The local review copy could not be saved. You can still create your strip.');
      return saved;
    });
    this.copies.set(id,copy);
    // Keep only in-flight captures and the current one in browser memory.
    void copy.then(() => { if (this.current !== id) this.copies.delete(id); });
    return id;
  }
  async follow(id: string, session: string): Promise<boolean> {
    const original = this.copies.get(id);
    if (!original || !await original) return false;
    const saved = await this.post(`/station-photos/${id}/session`, JSON.stringify({session_id:session}), 'application/json', true);
    this.copies.delete(id);
    this.message(id, saved ? 'Original saved locally. This booth will also keep your finished strip for staff review.' : 'Original saved locally, but the finished strip could not be queued for local review.');
    return saved;
  }
  async refresh(id: string): Promise<void> {
    if (!await this.available) return;
    try {
      const r = await this.request(`/station-photos/${id}/status`,{signal:AbortSignal.timeout(5000)});
      const s = r.ok ? await r.json() : null;
      if (s?.strip_saved) this.message(id,'Original photo and finished strip saved locally for staff review.');
    } catch { /* The native supervisor continues pending copies independently. */ }
  }
}
