export class AgentRegistry {
  #agents = new Map();
  register(agent) {
    if (!agent?.id || typeof agent.run !== "function") throw new TypeError("Agent harus memiliki id dan run().");
    this.#agents.set(agent.id, Object.freeze({ id: agent.id, description: agent.description || "", run: agent.run }));
  }
  list() { return [...this.#agents.values()].map(({ id, description }) => ({ id, description })); }
  async run(id, input, context = {}) {
    const agent = this.#agents.get(id);
    if (!agent) throw new Error("Agent tidak ditemukan: " + id);
    return agent.run(input, context);
  }
}
