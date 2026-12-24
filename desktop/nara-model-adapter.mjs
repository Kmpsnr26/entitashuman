export function createNaraModelAdapter({ bridges }) {
  return async function askNaraModel({ messages, tools, provider = 'chatgpt' }) {
    const id = provider === 'openai-api' ? 'openai' : provider;
    const bridge = bridges[id] || (!id ? bridges.chatgpt : null);
    if (!bridge?.ask) throw new Error('Pilih provider percakapan yang tersedia.');
    const definitions = tools.map(({ name, parameters }) => ({ name, parameters }));
    const instruction = [
      'Anda NARA Core. Pilih satu hasil JSON saja, tanpa markdown.',
      'Jawaban akhir: {"content":"teks jawaban"}',
      'Permintaan alat: {"tool_calls":[{"id":"call-1","type":"function","function":{"name":"nama","arguments":"{...}"}}]}',
      'Aplikasi yang mengeksekusi alat setelah persetujuan. Jangan mengklaim tindakan sudah dilakukan sebelum menerima hasil.',
      'Definisi alat: ' + JSON.stringify(definitions)
    ].join('\n');
    if (instruction.length > 3900) throw new Error('Definisi alat melebihi batas provider.');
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
    const result = await bridge.ask({
      message: instruction,
      history: history.slice(-10),
      ...(image ? { image } : {})
    });
    if (result?.error || !result?.text) throw new Error(result?.error || 'Provider tidak mengembalikan respons.');
    let parsed;
    try { parsed = JSON.parse(result.text.trim().replace(/^~~~(?:json)?\s*|\s*~~~$/g, '')); }
    catch {
      const raw = result.text.trim();
      const begin = raw.indexOf('{'), end = raw.lastIndexOf('}');
      try { parsed = JSON.parse(raw.slice(begin, end + 1)); } catch { throw new Error('Provider belum menghasilkan format tindakan NARA yang valid.'); }
    }
    if (typeof parsed.content !== 'string' && !Array.isArray(parsed.tool_calls)) throw new Error('Format respons NARA tidak valid.');
    return parsed;
  };
}
