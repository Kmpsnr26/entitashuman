export function selectModel(value, fallback) {
  const requested = typeof value?.modelId === 'string' ? value.modelId.trim() : '';
  if (requested.length > 200) throw new Error('ID model terlalu panjang.');
  return requested || fallback;
}

export function outputTokenLimit(value, fallback) {
  const limit = value?.maxOutputTokens;
  if (limit == null || limit === 0 || limit === '') return fallback;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 131072) {
    throw new Error('Batas token keluaran harus berupa bilangan bulat 1–131072.');
  }
  return limit;
}

export function requestSignal(controller, value) {
  return value?.signal instanceof AbortSignal
    ? AbortSignal.any([controller.signal, value.signal])
    : controller.signal;
}
