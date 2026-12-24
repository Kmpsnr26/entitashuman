export function createNvidiaViaOpenCode(opencode) {
  return {
    async status() {
      const status = await opencode.status();
      return { ...status, via: 'opencode', verified: false };
    },
    stop() {},
    async ask(value = {}) {
      const model = typeof value.modelId === 'string' ? value.modelId.trim() : '';
      if (!model) throw new Error('Pilih model NVIDIA di pengelola model terlebih dahulu.');
      return opencode.ask({ ...value, modelId: model.startsWith('nvidia/') ? model : 'nvidia/' + model });
    }
  };
}
