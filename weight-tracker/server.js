export class JournalServer {
  constructor(config, fetcher = (...args) => fetch(...args)) {
    this.url = config.url.replace(/\/$/, "");
    this.apiKey = config.key;
    this.fetcher = fetcher;
    this.session = null;
  }

  async request(path, { method = "GET", body, token, headers = {} } = {}) {
    if (!this.url || !this.apiKey) {
      throw new Error("Weight Tracker server is not configured. See the server setup guide.");
    }
    const response = await this.fetcher(`${this.url}${path}`, {
      method,
      headers: { apikey: this.apiKey, "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    let result;
    try {
      result = text ? JSON.parse(text) : null;
    } catch (error) {
      throw new Error("The server returned an invalid response.", { cause: error });
    }
    if (!response.ok) {
      throw new Error(result?.msg || result?.message || result?.error_description || `Server request failed (${response.status}).`);
    }
    return result;
  }

  async restore() {
    this.session = await window.AppAuth.session();
    return this.session;
  }

  async token() {
    await this.restore();
    if (!this.session) throw new Error("Please sign in again.");
    return this.session.access_token;
  }

  async load() {
    const token = await this.token();
    const rows = await this.request(`/rest/v1/weight_tracker_journals?user_id=eq.${encodeURIComponent(this.session.user.id)}&select=envelope,revision`, { token });
    if (!Array.isArray(rows) || rows.length > 1) throw new Error("The server returned invalid journal data.");
    if (rows.length && (!rows[0].envelope || typeof rows[0].envelope !== "object"
      || !Number.isSafeInteger(rows[0].revision) || rows[0].revision < 1)) {
      throw new Error("The server returned an invalid journal. Contact the administrator before making changes.");
    }
    return rows[0] || null;
  }

  async accountKey() {
    const token = await this.token();
    const candidate = Array.from(crypto.getRandomValues(new Uint8Array(32)),
      byte => byte.toString(16).padStart(2, "0")).join("");
    const result = await this.request("/rest/v1/rpc/weight_tracker_account_key", {
      method: "POST", token, body: { candidate },
    });
    if (typeof result !== "string" || !/^[0-9a-f]{64}$/.test(result)) {
      throw new Error("The server returned an invalid journal key.");
    }
    return result;
  }

  async save(envelope, revision) {
    const token = await this.token();
    const result = await this.request("/rest/v1/rpc/save_weight_tracker_journal", {
      method: "POST", token, body: { journal: envelope, expected_revision: revision },
    });
    if (!Number.isSafeInteger(result) || result < 1) {
      throw new Error("The server did not confirm the journal save. Sign out and sign in to reload it.");
    }
    return result;
  }

  async signOut() {
    try {
      await window.AppAuth.logout();
    } finally {
      this.session = null;
    }
  }
}
