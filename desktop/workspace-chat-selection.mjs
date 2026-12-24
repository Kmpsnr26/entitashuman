export function resolveWorkspaceChat(settings, selection = {}, fallbackProvider = 'chatgpt') {
  const agents = settings?.agents || [], models = settings?.models || [];
  const defaults = selection.followDefaults === false ? {} : settings?.defaults;
  const agentId = selection.agentId || defaults?.agentId || '';
  const agent = agentId ? agents.find(item => item.id === agentId) : null;
  if (agentId && !agent) throw new Error('Agen percakapan tidak ditemukan.');
  const modelId = selection.modelId || agent?.modelId || defaults?.modelId || '';
  const model = modelId ? models.find(item => item.id === modelId) : null;
  if (modelId && !model) throw new Error('Model percakapan tidak ditemukan.');
  return { provider: model?.provider || fallbackProvider, modelId: model?.modelId || '',
    maxOutputTokens: model?.limits?.maxOutputTokens || 0, model, agent };
}
