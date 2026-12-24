export function resolveWorkspaceSelection(state, active, { effective = true } = {}) {
  const models = Array.isArray(state?.models) ? state.models : [];
  const agents = Array.isArray(state?.agents) ? state.agents : [];
  const valid = (key, entries) => {
    const value = active?.[key] == null ? state?.defaults?.[key] || '' : active[key];
    return entries.some(item => item.id === value) ? value : '';
  };
  const selection = { modelId: valid('modelId', models), agentId: valid('agentId', agents) };
  if (!effective) return selection;
  const agent = agents.find(item => item.id === selection.agentId);
  if (agent?.modelId && models.some(item => item.id === agent.modelId)) selection.modelId = agent.modelId;
  const model = models.find(item => item.id === selection.modelId);
  return { ...selection, provider: model?.provider || '', followDefaults: false };
}

// Workspace settings are available in the conversation panel on desktop.
export function createModelAgentManager({ bridge, inventoryBridge, onSelectionChange = () => {}, root = document } = {}) {
  const form = root.querySelector('#chatForm');
  if (!form) return null;
  const element = (tag, text = '') => {
    const node = root.createElement(tag);
    if (text) node.textContent = text;
    return node;
  };
  const button = (text, action) => {
    const node = element('button', text);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  };
  const panel = element('details');
  panel.className = 'model-agent-manager';
  const summary = element('summary', 'Model dan agen');
  const body = element('div');
  body.className = 'model-agent-manager__body';
  const status = element('p', 'Memuat pengaturan…');
  status.className = 'model-agent-manager__status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  panel.append(summary, body, status);
  form.before(panel);
  if (!bridge?.list || !bridge?.saveModel || !bridge?.saveAgent || !bridge?.setDefault) {
    status.textContent = 'Pengelolaan model dan agen tersedia di aplikasi desktop.';
    return { panel, getSelection: () => ({ modelId: '', agentId: '', provider: '', followDefaults: false }) };
  }
  let state = { models: [], agents: [], mcpServers: [], defaults: {} };
  const active = { modelId: null, agentId: null };
  const resolvedSelection = () => resolveWorkspaceSelection(state, active, { effective: false });
  const getSelection = () => resolveWorkspaceSelection(state, active);
  let busy = false;
  const message = text => { status.textContent = text; };
  const errorMessage = error => error?.message || String(error || 'Terjadi kesalahan.');
  async function refresh() {
    const result = await bridge.list();
    if (result?.error) throw new Error(String(result.error));
    if (!result || !Array.isArray(result.models) || !Array.isArray(result.agents)) throw new Error('Data pengaturan tidak tersedia.');
    state = { ...result, mcpServers: Array.isArray(result.mcpServers) ? result.mcpServers : [] };
    render();
    onSelectionChange(getSelection());
  }
  async function run(action, success) {
    if (busy) return;
    busy = true;
    message('Menyimpan…');
    try {
      const result = await action();
      if (result?.error) throw new Error(typeof result.error === 'string' ? result.error : result.error.message || 'Penyimpanan gagal.');
      await refresh();
      message(success);
    } catch (error) { message(errorMessage(error)); }
    finally { busy = false; }
  }
  function field(parent, title, input) {
    const label = element('label');
    label.append(element('span', title), input);
    parent.append(label);
    return input;
  }
  function textInput(parent, title, value = '', { required = false, max = 200, multiline = false } = {}) {
    const input = element(multiline ? 'textarea' : 'input');
    if (!multiline) input.type = 'text';
    input.value = value ?? '';
    input.required = required;
    input.maxLength = max;
    if (multiline) input.rows = 3;
    return field(parent, title, input);
  }
  function numeric(parent, title, value) {
    const input = element('input');
    input.type = 'number';
    input.min = '0';
    input.max = '2147483647';
    input.step = '1';
    input.value = value || '';
    input.placeholder = '0 / belum diatur';
    return field(parent, title, input);
  }
  function select(parent, title, values, current, emptyLabel) {
    const input = element('select');
    const blank = element('option', emptyLabel);
    blank.value = '';
    input.append(blank);
    for (const item of values) {
      const option = element('option', item.label || item.name || item.modelId);
      option.value = item.id;
      input.append(option);
    }
    input.value = current || '';
    return field(parent, title, input);
  }
  function check(parent, title, value) {
    const label = element('label');
    label.className = 'model-agent-manager__check';
    const input = element('input');
    input.type = 'checkbox';
    input.checked = value === true;
    label.append(input, element('span', title));
    parent.append(label);
    return input;
  }
  const csv = value => value.split(',').map(item => item.trim()).filter(Boolean);
  const modelLabel = model => (model.label || model.modelId) + ' · ' + model.provider;
  const modelsForSelect = () => state.models.map(model => ({ id: model.id, label: modelLabel(model) }));
  let editor;
  function showInventory(sheet) {
    if (!inventoryBridge?.status) return;
    const details = element('details');
    details.append(element('summary', 'Lihat ID alat, keterampilan, dan plugin terdaftar'));
    const content = element('div', 'Memuat daftar…');
    details.append(content);
    sheet.append(details);
    Promise.resolve().then(() => inventoryBridge.status()).then(result => {
      const inventory = result?.runtime || result;
      content.replaceChildren();
      for (const [title, items, key] of [
        ['Alat', (inventory?.tools || []).filter(item => !item.category || item.category === 'tool'), 'name'],
        ['Keterampilan', inventory?.skills || [], 'id'],
        ['Plugin', inventory?.plugins || [], 'id']
      ]) {
        const names = items.map(item => typeof item === 'string' ? item : item[key]).filter(Boolean);
        content.append(element('p', title + ': ' + (names.join(', ') || 'belum tersedia')));
      }
    }).catch(() => { content.textContent = 'Daftar terdaftar belum tersedia.'; });
  }
  function edit(kind, item = {}) {
    editor.replaceChildren();
    const isModel = kind === 'model';
    const isMcp = kind === 'mcp';
    const heading = element('h4', (item.id ? 'Ubah ' : 'Tambah ') + (isModel ? 'model' : isMcp ? 'server MCP' : 'agen'));
    const sheet = element('form');
    sheet.className = 'model-agent-manager__editor';
    editor.append(heading, sheet);
    let collect;
    if (isModel) {
      const provider = textInput(sheet, 'ID penyedia', item.provider, { required: true, max: 80 });
      provider.placeholder = 'misalnya openai, nvidia, opencode';
      const modelId = textInput(sheet, 'ID model pada penyedia', item.modelId, { required: true });
      const label = textInput(sheet, 'Nama tampilan', item.label, { max: 120 });
      const fallback = select(sheet, 'Model cadangan', modelsForSelect().filter(model => model.id !== item.id), item.fallbackModelId, 'Tanpa model cadangan');
      const context = numeric(sheet, 'Jendela konteks', item.contextWindow);
      const caps = element('fieldset');
      caps.append(element('legend', 'Kemampuan yang dicatat'));
      sheet.append(caps);
      const streaming = check(caps, 'Streaming', item.capabilities?.streaming);
      const tools = check(caps, 'Alat', item.capabilities?.tools);
      const vision = check(caps, 'Vision', item.capabilities?.vision);
      const tokens = numeric(sheet, 'Batas token keluaran', item.limits?.maxOutputTokens);
      const timeout = numeric(sheet, 'Batas waktu (ms)', item.limits?.timeoutMs);
      const calls = numeric(sheet, 'Batas panggilan', item.limits?.maxCalls);
      collect = () => ({
        id: item.id, provider: provider.value, modelId: modelId.value, label: label.value, fallbackModelId: fallback.value,
        contextWindow: context.value,
        capabilities: { streaming: streaming.checked, tools: tools.checked, vision: vision.checked },
        limits: { maxOutputTokens: tokens.value, timeoutMs: timeout.value, maxCalls: calls.value }
      });
    } else if (isMcp) {
      const id = textInput(sheet, 'ID server MCP', item.id, { required: true, max: 80 });
      id.readOnly = Boolean(item.id);
      id.placeholder = 'contoh: workspace-tools';
      const command = textInput(sheet, 'Perintah server', item.command, { required: true, max: 1024 });
      const args = textInput(sheet, 'Argumen (daftar JSON)', JSON.stringify(item.args || []), { max: 16000, multiline: true });
      const cwd = textInput(sheet, 'Direktori kerja (opsional)', item.cwd, { max: 1024 });
      const enabled = check(sheet, 'Aktifkan server', item.enabled);
      const timeout = numeric(sheet, 'Batas waktu (ms)', item.timeoutMs || 30000);
      sheet.append(element('p', 'Perubahan diterapkan saat disimpan. Hindari memasukkan kunci atau kredensial dalam argumen.'));
      collect = () => {
        let parsed;
        try { parsed = JSON.parse(args.value); } catch { throw new Error('Argumen harus berupa daftar JSON, misalnya ["--contoh"].'); }
        if (!Array.isArray(parsed) || parsed.some(value => typeof value !== 'string')) throw new Error('Argumen harus berupa daftar teks.');
        return { id: id.value, command: command.value, args: parsed, cwd: cwd.value, enabled: enabled.checked, timeoutMs: timeout.value };
      };
    } else {
      const name = textInput(sheet, 'Nama agen', item.name, { required: true, max: 120 });
      const instruction = textInput(sheet, 'Instruksi', item.instruction, { required: true, max: 16000, multiline: true });
      const model = select(sheet, 'Model agen', modelsForSelect(), item.modelId, 'Gunakan pilihan percakapan');
      const tools = textInput(sheet, 'ID alat (pisahkan koma)', (item.tools || []).join(', '), { max: 8000 });
      const skills = textInput(sheet, 'ID keterampilan (pisahkan koma)', (item.skills || []).join(', '), { max: 8000 });
      const plugins = textInput(sheet, 'ID plugin (pisahkan koma)', (item.plugins || []).join(', '), { max: 8000 });
      const timeout = numeric(sheet, 'Batas waktu (ms)', item.limits?.timeoutMs);
      const calls = numeric(sheet, 'Batas panggilan', item.limits?.maxCalls);
      showInventory(sheet);
      collect = () => ({
        id: item.id, name: name.value, instruction: instruction.value, modelId: model.value,
        tools: csv(tools.value), skills: csv(skills.value), plugins: csv(plugins.value),
        limits: { timeoutMs: timeout.value, maxCalls: calls.value }
      });
    }
    const actions = element('div');
    actions.className = 'model-agent-manager__actions';
    const save = element('button', 'Simpan');
    save.type = 'submit';
    actions.append(save, button('Batal', () => editor.replaceChildren()));
    sheet.append(actions);
    sheet.addEventListener('submit', event => {
      event.preventDefault();
      let value;
      try { value = collect(); } catch (error) { message(errorMessage(error)); return; }
      run(() => isModel ? bridge.saveModel(value) : isMcp ? bridge.saveMcpServer(value) : bridge.saveAgent(value),
        isMcp ? 'Konfigurasi MCP tersimpan.' : 'Pengaturan tersimpan. Koneksi belum diuji.');
    });
    sheet.querySelector('input, textarea')?.focus();
  }
  function render() {
    const selection = element('section');
    selection.append(element('h4', 'Pilihan percakapan'));
    function activeSelect(title, values, key, blankText) {
      const input = select(selection, title, values, '', blankText);
      const follow = element('option', 'Ikuti default tersimpan');
      follow.value = '@default';
      input.prepend(follow);
      input.value = active[key] === null ? '@default' : active[key];
      input.addEventListener('change', () => {
        active[key] = input.value === '@default' ? null : input.value;
        onSelectionChange(getSelection());
        message('Pilihan percakapan ini diperbarui.');
      });
    }
    activeSelect('Model percakapan ini', modelsForSelect(), 'modelId', 'Tanpa model khusus');
    activeSelect('Agen percakapan ini', state.agents, 'agentId', 'Tanpa agen khusus');
    selection.append(element('p', 'Model yang ditetapkan pada agen mendapat prioritas.'));
    const apply = button('Simpan pilihan sebagai default', () => run(
      () => bridge.setDefault(resolvedSelection()), 'Default tersimpan.'
    ));
    selection.append(apply);
    function collection(kind, title, entries) {
      const section = element('section');
      const isModel = kind === 'model';
      section.append(element('h4', title));
      if (!entries.length) section.append(element('p', 'Belum ada ' + (isModel ? 'model.' : 'agen.')));
      for (const item of entries) {
        const row = element('div');
        row.className = 'model-agent-manager__row';
        const info = element('span', isModel ? modelLabel(item) : item.name);
        const remove = button('Hapus', () => {
          if (remove.dataset.confirm !== '1') {
            remove.dataset.confirm = '1';
            remove.textContent = 'Hapus sekarang';
            return;
          }
          run(() => isModel ? bridge.deleteModel(item.id) : bridge.deleteAgent(item.id), 'Data dihapus.');
        });
        row.append(info, button('Ubah', () => edit(kind, item)), remove);
        section.append(row);
      }
      section.append(button('Tambah ' + (isModel ? 'model' : 'agen'), () => edit(kind)));
      return section;
    }
    editor = element('section');
    editor.className = 'model-agent-manager__edit-area';
    const sections = [selection, collection('model', 'Daftar model', state.models), collection('agent', 'Daftar agen', state.agents)];
    if (bridge.saveMcpServer && bridge.deleteMcpServer) {
      const mcp = element('section');
      mcp.append(element('h4', 'Server MCP'), element('p', 'Perubahan diterapkan saat disimpan.'));
      if (!state.mcpServers.length) mcp.append(element('p', 'Belum ada server MCP.'));
      for (const item of state.mcpServers) {
        const row = element('div');
        row.className = 'model-agent-manager__row';
        const remove = button('Hapus', () => {
          if (remove.dataset.confirm !== '1') { remove.dataset.confirm = '1'; remove.textContent = 'Hapus sekarang'; return; }
          run(() => bridge.deleteMcpServer(item.id), 'Konfigurasi MCP dihapus.');
        });
        row.append(element('span', item.id + (item.enabled ? ' · diaktifkan' : ' · nonaktif')), button('Ubah', () => edit('mcp', item)), remove);
        mcp.append(row);
      }
      mcp.append(button('Tambah server MCP', () => edit('mcp')));
      sections.push(mcp);
    }
    body.replaceChildren(...sections, editor);
  }
  function reloadPanel() {
    return refresh().then(() => message('Metadata tersimpan di perangkat. Koneksi model belum diuji.'))
      .catch(error => message(errorMessage(error)));
  }
  panel.addEventListener('toggle', () => { if (panel.open && !busy) void reloadPanel(); });
  void reloadPanel();
  return { panel, refresh, getSelection };
}
