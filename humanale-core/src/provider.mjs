export class OpenAICompatibleProvider {
  constructor({ endpoint, model, apiKey }) { Object.assign(this, { endpoint, model, apiKey }); }
  get configured() { return Boolean(this.endpoint && this.model && this.apiKey); }
  async complete(messages) {
    if (!this.configured) return null;
    const base = this.endpoint.endsWith("/") ? this.endpoint.slice(0, -1) : this.endpoint;
    const response = await fetch(base + "/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + this.apiKey },
      body: JSON.stringify({ model: this.model, messages, temperature: 0.3 })
    });
    if (!response.ok) throw new Error("Provider AI gagal: HTTP " + response.status);
    const data = await response.json();
    return data.choices?.[0]?.message?.content || "";
  }
}
