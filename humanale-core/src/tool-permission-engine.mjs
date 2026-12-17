export class ToolPermissionEngine {
  #tools = new Map();
  register({ id, description = "", risk = "read", run }) {
    if (!id || typeof run !== "function") throw new TypeError("Tool harus memiliki id dan run().");
    if (!["read", "write"].includes(risk)) throw new TypeError("Risk tool tidak valid.");
    this.#tools.set(id, { id, description, risk, run });
  }
  list() { return [...this.#tools.values()].map(({ id, description, risk }) => ({ id, description, risk })); }
  async invoke(id, input = {}, { confirmed = false } = {}) {
    const tool = this.#tools.get(id);
    if (!tool) throw new Error("Tool tidak diizinkan: " + id);
    if (tool.risk === "write" && confirmed !== true) {
      return { requiresConfirmation: true, tool: id, risk: tool.risk, input };
    }
    return { executed: true, tool: id, result: await tool.run(input) };
  }
}
