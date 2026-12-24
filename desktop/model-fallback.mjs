export async function runWithModelFallback({ model, modelStore, signal, messages = [], invoke }) {
  try { return { result: await invoke(model), fallback: null }; }
  catch (error) {
    if (!model?.fallbackModelId || !modelStore || signal?.aborted || messages.some(item => item.role === 'tool')) throw error;
    const { models } = await modelStore.list();
    const fallback = models.find(item => item.id === model.fallbackModelId);
    if (!fallback || fallback.id === model.id || signal?.aborted) throw error;
    return { result: await invoke(fallback), fallback };
  }
}

export function createNaraFallbackProvider(provider, modelStore) {
  return async request => {
    const { result, fallback } = await runWithModelFallback({
      model: request.modelConfig, modelStore, signal: request.signal, messages: request.messages,
      invoke: model => provider(model && model !== request.modelConfig ? {
        ...request, provider: model.provider, model: model.modelId, modelConfig: model,
        tools: model.capabilities?.tools === false ? [] : request.tools
      } : request)
    });
    if (fallback?.capabilities?.tools === false && result?.tool_calls?.length) {
      throw new Error('Model cadangan tidak mendukung pemanggilan alat.');
    }
    return fallback ? { ...result, fallbackModel: fallback } : result;
  };
}
