export function createNaraModelAdapter({ bridges }) {
  return async function askNaraModel({ messages = [], tools = [], provider = 'chatgpt', model, modelConfig, signal }) {
    const id = provider === 'openai-api' ? 'openai' : provider;
    const bridge = bridges[id] || (!id ? bridges.chatgpt : null);
    if (!bridge?.ask) throw new Error('Pilih provider percakapan yang tersedia.');
    const modelId = modelConfig?.modelId || model;
    if (modelId && ['chatgpt', 'copilot'].includes(id)) {
      throw new Error('Provider ' + id + ' tidak mendukung pemilihan model dari aplikasi ini.');
    }
    const system = messages.filter(m => m.role === 'system').map(m => String(m.content || '')).join('\n');
    const definitions = tools.map(({ name, parameters }) => ({ name, parameters }));
    const lines = [
      'Anda NARA Core. Pilih satu hasil JSON saja, tanpa markdown.',
      'Jawaban akhir: {"content":"teks jawaban"}',
      'Permintaan alat: {"tool_calls":[{"id":"call-1","type":"function","function":{"name":"nama","arguments":"{...}"}}]}',
      'Aplikasi mengeksekusi alat setelah persetujuan. Jangan mengklaim tindakan sudah dilakukan sebelum menerima hasil.',
      ...(system ? ['Instruksi NARA: ' + system] : [])
    ];
    let instruction = lines.join('\n');
    if (instruction.length > 3900) throw new Error('Instruksi agen melebihi batas provider. Ringkas instruksi agen.');
    const supplemental = [];
    const fullDefinitions = 'Definisi alat: ' + JSON.stringify(definitions);
    if ((instruction + '\n' + fullDefinitions).length <= 3900) instruction += '\n' + fullDefinitions;
    else {
      instruction += '\nDefinisi alat tersedia dalam riwayat berlabel Definisi alat.';
      let group = [];
      const flush = () => {
        if (group.length) supplemental.push({ role: 'user', content: 'Definisi alat: ' + JSON.stringify(group) });
        group = [];
      };
      for (const definition of definitions) {
        if (JSON.stringify([definition]).length > 7000) throw new Error('Definisi alat melebihi batas provider.');
        if (JSON.stringify([...group, definition]).length > 7000) flush();
        group.push(definition);
      }
      flush();
      if (supplemental.length > 4) throw new Error('Jumlah definisi alat melebihi batas provider.');
    }
    const descriptions = tools.filter(t => t.description).map(({ name, description }) => ({ name, description }));
    if (descriptions.length) {
      const text = 'Deskripsi alat: ' + JSON.stringify(descriptions);
      if ((instruction + '\n' + text).length <= 3900) instruction += '\n' + text;
      else if (text.length <= 7000) supplemental.push({ role: 'user', content: text });
    }
    let image;
    const history = [];
    for (const m of messages) {
      if (m.role === 'system') continue;
      if (m.role === 'tool') {
        const value = m.content;
        if (value?.mimeType === 'image/jpeg' && typeof value.data === 'string') {
          image = 'data:image/jpeg;base64,' + value.data;
          history.push({ role: 'user', content: 'Hasil alat ' + m.name + ' adalah gambar desktop terlampir.' });
        } else history.push({ role: 'user', content: ('Hasil alat ' + m.name + ': ' + JSON.stringify(value)).slice(0, 7500) });
      } else if (m.role === 'assistant' && m.tool_calls) {
        history.push({ role: 'assistant', content: JSON.stringify(m.tool_calls).slice(0, 7500) });
      } else if (['user', 'assistant'].includes(m.role)) history.push({ role: m.role, content: String(m.content || '').slice(0, 7500) });
    }
    if (image && modelConfig?.capabilities?.vision === false) throw new Error('Model yang dipilih tidak mendukung gambar.');
    const result = await bridge.ask({
      message: instruction,
      purpose: 'nara-planning',
      history: [...supplemental, ...history.slice(-(10 - supplemental.length))],
      ...(modelId ? { modelId } : {}),
      ...(modelConfig?.limits?.maxOutputTokens ? { maxOutputTokens: modelConfig.limits.maxOutputTokens } : {}),
      ...(signal ? { signal } : {}),
      ...(image ? { image } : {})
    });
    if (result?.error || !result?.text) throw new Error(result?.error || 'Provider tidak mengembalikan respons.');
    let parsed;
    try { parsed = JSON.parse(result.text.trim().replace(/^(?:~~~|```)(?:json)?\s*|\s*(?:~~~|```)$/g, '')); }
    catch {
      const raw = result.text.trim();
      const begin = raw.indexOf('{'), end = raw.lastIndexOf('}');
      try { parsed = JSON.parse(raw.slice(begin, end + 1)); } catch { throw new Error('Provider belum menghasilkan format tindakan NARA yang valid.'); }
    }
    if (typeof parsed.content !== 'string' && !Array.isArray(parsed.tool_calls)) throw new Error('Format respons NARA tidak valid.');
    return parsed;
  };
}
