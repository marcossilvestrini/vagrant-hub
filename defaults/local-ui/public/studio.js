const state = {
  profiles: [],
  providers: [],
  selectedProfile: null,
  selectedProviders: new Set(),
  selectedFamily: 'all',
  selectedArchitecture: 'all',
  expandedFamilies: new Set(),
  status: null,
  jobId: null,
  logOffset: 0,
  pollTimer: null,
  building: false,
};

const $ = (selector) => document.querySelector(selector);
const elements = {
  connection: $('#connection-state'),
  host: $('#host-name'),
  dependencyList: $('#dependency-list'),
  environmentDot: $('#environment-dot'),
  profileCount: $('#profile-count'),
  profileSearch: $('#profile-search'),
  familyFilter: $('#family-filter'),
  architectureFilter: $('#architecture-filter'),
  shortcutLabel: $('#shortcut-label'),
  profileList: $('#profile-list'),
  selectedProfile: $('#selected-profile'),
  providerGrid: $('#provider-grid'),
  selectCompatible: $('#select-compatible'),
  publishCheckbox: $('#publish-checkbox'),
  publishDescription: $('#publish-description'),
  publishStatus: $('#publish-status'),
  selectionSummary: $('#selection-summary'),
  buildButton: $('#build-button'),
  readyMark: $('#ready-mark'),
  summaryOs: $('#summary-os'),
  summaryArch: $('#summary-arch'),
  summaryProviders: $('#summary-providers'),
  summaryDestination: $('#summary-destination'),
  buildPanel: $('#build-panel'),
  buildTitle: $('#build-title'),
  jobState: $('#job-state'),
  progressBar: $('#progress-bar'),
  terminal: $('#terminal'),
  terminalOutput: $('#terminal-output'),
  terminalCaret: $('#terminal-caret'),
  buildResult: $('#build-result'),
};

const icon = (name) => {
  const paths = {
    check: '<path d="m5 12 4 4L19 6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/>',
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name] || paths.check}</svg>`;
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function formatArchitecture(architecture) {
  return ({ x86_64: 'x86_64', aarch64: 'ARM64', arm64: 'ARM64', i386: 'x86' })[architecture] || architecture || '—';
}

const distroMarks = {
  almalinux: ['#00A3E0', '<path d="M12 3.1 20.9 8.2v7.6L12 20.9l-8.9-5.1V8.2L12 3.1Z"/><path d="m7 9.1 5-2.9 5 2.9v5.8l-5 2.9-5-2.9V9.1Z"/>'],
  amazonlinux: ['#FF9900', '<path d="M4 8.2 12 3.8l8 4.4v7.6l-8 4.4-8-4.4V8.2Z"/><path d="M7.1 10.2 12 7.5l4.9 2.7v4.6L12 17.5l-4.9-2.7v-4.6Z"/><path d="M8 20c3.2 1.4 7.6.8 10.3-1.4"/>'],
  centos: ['#7B2F9C', '<path d="M12 3 16 7l5.7-.7L21 12l.7 5.7L16 17l-4 4-4-4-5.7.7L3 12l-.7-5.7L8 7l4-4Z"/><path d="m8 8 8 8m0-8-8 8"/>'],
  debian: ['#D70A53', '<path d="M13.5 4.2c-3.8-.8-7.2 1.6-7.5 5.2-.3 3.1 2.1 5.5 4.8 5.2 2.3-.2 3.5-2.4 2.5-4.1-.7-1.2-2.6-1.4-3.5-.4-.9 1-.4 2.5.7 2.9"/><path d="M13.2 4.1c3.6 1 5.2 4.3 4.1 7.2-.8 2-2.4 2.8-4 3.2"/><path d="M13.1 4.1c1.2.1 2.1.5 2.8 1.2"/>'],
  fedora: ['#51A2DA', '<path d="M14.8 4.1A4.8 4.8 0 0 0 10 8.9v1.4H8.6a3.4 3.4 0 1 0 0 6.8H10v2.8h4.1a5.9 5.9 0 0 0 5.9-5.9V8.9a4.8 4.8 0 0 0-5.2-4.8Z"/><path d="M10 10.3h4.6M10 17.1l6.1-6.8"/>'],
  freebsd: ['#AB2B28', '<path d="M6.4 8.3 4 5.5l4.3.7A8.8 8.8 0 0 1 12 5.4c4.6 0 8.3 3.2 8.3 7.1s-3.7 7.1-8.3 7.1-8.3-3.2-8.3-7.1c0-1.6 1-3.2 2.7-4.2Z"/><path d="m8.5 12 1 .2m5-0.2-1 .2m-2.7 2.3c.8.6 1.6.6 2.4 0"/><path d="m17.8 7.7 2-2.2-3.6.6"/>'],
  macos: ['#A2AAAD', '<path d="M15.9 12.6c0-2 1.6-3 1.7-3.1a3.8 3.8 0 0 0-3-1.6c-1.3-.1-2.4.7-3 .7-.7 0-1.6-.7-2.7-.7a4 4 0 0 0-3.4 2.1c-1.4 2.5-.4 6.2 1 8.2.7 1 1.5 2 2.5 2s1.4-.6 2.7-.6 1.7.6 2.7.6 1.7-1 2.4-2c.8-1.1 1.1-2.1 1.1-2.2-.1 0-2-.8-2-3.4ZM14.1 6.5a3.7 3.7 0 0 0 .9-2.7 3.8 3.8 0 0 0-2.5 1.3 3.5 3.5 0 0 0-.9 2.6 3.2 3.2 0 0 0 2.5-1.2Z"/>'],
  opensuse: ['#73BA25', '<path d="M5 7.2a3.2 3.2 0 1 1 6.4 0c0 1.2-.6 2.1-1.8 3.4l-3.2 3.5a3 3 0 0 0 2.3 5h6.1a4.2 4.2 0 1 0-3.7-2.2"/><circle cx="17" cy="7.5" r="3.1"/><circle cx="17" cy="7.5" r="1"/>'],
  oraclelinux: ['#F80000', '<path d="M7.2 5.1h9.6a6.9 6.9 0 1 1 0 13.8H7.2a6.9 6.9 0 1 1 0-13.8Z"/><path d="M7.8 8.2h8.4a3.8 3.8 0 1 1 0 7.6H7.8a3.8 3.8 0 1 1 0-7.6Z"/>'],
  rhel: ['#EE0000', '<path d="M6 19V5h7.4a4.2 4.2 0 0 1 1.8 8l3.1 6h-3.7l-2.7-5.5H9.2V19H6Z"/><path d="M9.2 8v2.7h4.1a1.4 1.4 0 1 0 0-2.7H9.2Z"/>'],
  rockylinux: ['#10B981', '<path d="m3.5 18.8 5.2-9.2 3.3 5.1 2.2-3.5 6.3 7.6H3.5Z"/><path d="m8.7 9.6 2.5-4.4 3 4.5"/>'],
  sles: ['#30BA78', '<path d="M4 16.8c3.7 0 4.7-1.2 6.3-3.3 1.4-1.8 2.5-2.8 5.8-2.8h3.8"/><path d="m16.5 7.7 3.4 3-3.4 3"/><path d="M4 7.2h4.5"/>'],
  solaris: ['#E98300', '<circle cx="12" cy="12" r="8.7"/><path d="M4.4 9h15.2M4.4 15h15.2M9 4.4v15.2m6-15.2v15.2"/>'],
  ubuntu: ['#E95420', '<circle cx="12" cy="12" r="6.1"/><circle cx="12" cy="3.8" r="1.8"/><circle cx="4.9" cy="16.1" r="1.8"/><circle cx="19.1" cy="16.1" r="1.8"/><path d="m10 6.3 1.1-1.1m-3 8.9-1.4.5m9.5-.5 1.3.5"/>'],
  windows: ['#00A4EF', '<path d="m3 5.2 8-1.1v7H3v-5.9Zm10-1.4 8-1.1v8.4h-8V3.8ZM3 12.5h8v7L3 18.4v-5.9Zm10 0h8v8.4l-8-1.1v-7.3Z"/>'],
};

function distroIcon(family) {
  const [color, mark] = distroMarks[family] || ['#8AA4C4', '<circle cx="12" cy="12" r="8"/><path d="M8 12h8"/>'];
  return `<svg class="distro-logo" style="color:${color}" viewBox="0 0 24 24" role="img" aria-label="${escapeHtml(familyLabel(family))}"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${mark}</g></svg>`;
}

function distroBadge(family) {
  const color = distroMarks[family]?.[0] || '#8AA4C4';
  return `<span class="os-symbol" style="--distro-color:${color}">${distroIcon(family)}</span>`;
}

const naturalSort = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
const familyLabels = {
  almalinux: 'AlmaLinux', amazonlinux: 'Amazon Linux', centos: 'CentOS Stream', debian: 'Debian',
  fedora: 'Fedora', freebsd: 'FreeBSD', macos: 'macOS', opensuse: 'openSUSE', oraclelinux: 'Oracle Linux',
  rhel: 'Red Hat Enterprise Linux', rockylinux: 'Rocky Linux', sles: 'SUSE Linux Enterprise', solaris: 'Solaris', ubuntu: 'Ubuntu', windows: 'Windows',
};

function familyLabel(family) {
  return familyLabels[family] || family.replace(/(^|[-_])\w/g, (part) => part.toUpperCase());
}

function architectureMatches(profile) {
  if (state.selectedArchitecture === 'all') return true;
  if (state.selectedArchitecture === 'aarch64') return ['aarch64', 'arm64'].includes(profile.architecture);
  return profile.architecture === state.selectedArchitecture;
}

function clearSelectionIfFilteredOut() {
  const profile = state.selectedProfile;
  if (profile && ((state.selectedFamily !== 'all' && state.selectedFamily !== profile.family) || !architectureMatches(profile))) {
    state.selectedProfile = null;
    state.selectedProviders.clear();
  }
}

function populateFamilyFilter() {
  const families = [...new Set(state.profiles.map((profile) => profile.family))].sort(naturalSort.compare);
  elements.familyFilter.innerHTML = '<option value="all">Todas as distribuições</option>' + families.map((family) => {
    const count = state.profiles.filter((profile) => profile.family === family).length;
    return `<option value="${escapeHtml(family)}">${escapeHtml(familyLabel(family))} · ${count}</option>`;
  }).join('');
  elements.familyFilter.value = state.selectedFamily;
}

async function request(path, options) {
  const response = await fetch(path, { headers: { 'content-type': 'application/json' }, ...options });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || `Erro HTTP ${response.status}`);
  return body;
}

function renderProfiles() {
  const query = elements.profileSearch.value.trim().toLocaleLowerCase('pt-BR');
  const filtered = state.profiles.filter((profile) => {
    const matchesFamily = state.selectedFamily === 'all' || profile.family === state.selectedFamily;
    const haystack = `${profile.family} ${familyLabel(profile.family)} ${profile.os} ${profile.version} ${profile.architecture} ${profile.file}`.toLocaleLowerCase('pt-BR');
    return matchesFamily && architectureMatches(profile) && haystack.includes(query);
  }).sort((left, right) => naturalSort.compare(left.family, right.family) || naturalSort.compare(left.version, right.version) || naturalSort.compare(left.architecture, right.architecture));
  elements.profileCount.textContent = `${filtered.length} de ${state.profiles.length} perfis`;
  if (!filtered.length) {
    elements.profileList.innerHTML = '<div class="empty-filter">Nenhum perfil corresponde à busca.</div>';
    return;
  }
  const families = [...new Set(filtered.map((profile) => profile.family))];
  elements.profileList.innerHTML = families.map((family) => {
    const familyProfiles = filtered.filter((profile) => profile.family === family);
    const expanded = state.expandedFamilies.has(family) || state.selectedFamily === family || Boolean(query);
    const architectures = [...new Set(familyProfiles.map((profile) => profile.architecture))].sort((left, right) => (left === 'x86_64' ? -1 : 1) - (right === 'x86_64' ? -1 : 1));
    const architectureSections = architectures.map((architecture) => {
      const releases = familyProfiles.filter((profile) => profile.architecture === architecture);
      const cards = releases.map((profile) => {
        const selected = profile.id === state.selectedProfile?.id;
        const title = `${familyLabel(family)} ${profile.version}`;
        return `<button type="button" role="option" aria-selected="${selected}" class="profile-option${selected ? ' selected' : ''}" data-profile-id="${escapeHtml(profile.id)}">${distroBadge(family)}<span class="profile-option-copy"><strong>${escapeHtml(title)}</strong><small>${escapeHtml(profile.file.replace('.pkrvars.hcl', ''))}</small></span><span class="arch-tag">${escapeHtml(formatArchitecture(profile.architecture))}</span></button>`;
      }).join('');
      return `<section class="architecture-section" role="group" aria-label="${escapeHtml(formatArchitecture(architecture))}"><div class="architecture-heading"><span>${escapeHtml(formatArchitecture(architecture))}</span><small>${releases.length} perfil${releases.length === 1 ? '' : 's'}</small></div><div class="architecture-profiles">${cards}</div></section>`;
    }).join('');
    return `<section class="distro-group${expanded ? ' expanded' : ''}" role="group" aria-label="${escapeHtml(familyLabel(family))}"><button type="button" class="distro-heading" data-family-toggle="${escapeHtml(family)}" aria-expanded="${expanded}">${distroBadge(family)}<span class="distro-heading-copy"><strong>${escapeHtml(familyLabel(family))}</strong><small>${familyProfiles.length} perfil${familyProfiles.length === 1 ? '' : 's'} disponível${familyProfiles.length === 1 ? '' : 'is'}</small></span><span class="distro-chevron">⌄</span></button>${expanded ? `<div class="distro-content">${architectureSections}</div>` : ''}</section>`;
  }).join('');
  elements.profileList.querySelectorAll('[data-family-toggle]').forEach((button) => button.addEventListener('click', () => {
    const family = button.dataset.familyToggle;
    if (state.expandedFamilies.has(family)) state.expandedFamilies.delete(family);
    else state.expandedFamilies.add(family);
    renderProfiles();
  }));
  elements.profileList.querySelectorAll('[data-profile-id]').forEach((button) => button.addEventListener('click', () => selectProfile(button.dataset.profileId)));
}

function selectProfile(profileId) {
  state.selectedProfile = state.profiles.find((profile) => profile.id === profileId) || null;
  if (state.selectedProfile) state.expandedFamilies.add(state.selectedProfile.family);
  state.selectedProviders.clear();
  renderProfiles();
  renderProviders();
  updateSummary();
}

function renderProviders() {
  const profile = state.selectedProfile;
  elements.selectCompatible.disabled = !profile || state.building;
  if (!profile) {
    elements.providerGrid.innerHTML = '<div class="provider-empty">Selecione um perfil para ver os providers.</div>';
    return;
  }
  elements.providerGrid.innerHTML = profile.providers.map((provider) => {
    const available = provider.supported && provider.installed;
    const selected = state.selectedProviders.has(provider.id);
    const reason = provider.reason || 'Disponível';
    return `<button type="button" class="provider-option${selected ? ' selected' : ''}${available ? '' : ' disabled'}" data-provider-id="${escapeHtml(provider.id)}" data-color="${escapeHtml(provider.color)}" aria-pressed="${selected}" ${available ? '' : 'disabled'}><span class="provider-check">${icon('check')}</span><span class="provider-icon">${escapeHtml(provider.id.slice(0, 2).toUpperCase())}</span><span class="provider-copy"><strong>${escapeHtml(provider.name)}</strong><small>${escapeHtml(reason)}</small></span>${provider.experimental ? '<span class="experimental-badge">EXPERIMENTAL</span>' : ''}</button>`;
  }).join('');
  elements.providerGrid.querySelectorAll('[data-provider-id]:not(:disabled)').forEach((button) => button.addEventListener('click', () => {
    const id = button.dataset.providerId;
    if (state.selectedProviders.has(id)) state.selectedProviders.delete(id);
    else state.selectedProviders.add(id);
    renderProviders();
    updateSummary();
  }));
}

function updateSummary() {
  const profile = state.selectedProfile;
  const selected = profile?.providers.filter((provider) => state.selectedProviders.has(provider.id)) || [];
  const ready = Boolean(profile && selected.length && state.status?.packer.available && state.status?.powershell.available && !state.building);
  elements.summaryOs.textContent = profile ? `${familyLabel(profile.family)} ${profile.version}` : 'Nenhum perfil';
  elements.summaryArch.textContent = profile ? formatArchitecture(profile.architecture) : '—';
  elements.summaryProviders.textContent = selected.length ? selected.map((provider) => provider.name.replace(' Workstation / Fusion', '')).join(', ') : 'Nenhum';
  elements.summaryDestination.textContent = profile ? `boxes/${profile.os}/${profile.version}/<provider>/` : 'boxes/';
  elements.selectionSummary.textContent = !profile ? 'Selecione um perfil e um provider.' : !selected.length ? 'Agora selecione ao menos um provider.' : `${selected.length} provider${selected.length > 1 ? 's' : ''} selecionado${selected.length > 1 ? 's' : ''}.`;
  elements.buildButton.disabled = !ready;
  elements.readyMark.classList.toggle('ready', ready);
  if (profile) {
    elements.selectedProfile.hidden = false;
    elements.selectedProfile.innerHTML = `<span><strong>${escapeHtml(familyLabel(profile.family))} ${escapeHtml(profile.version)}</strong> · ${escapeHtml(formatArchitecture(profile.architecture))}</span><span>${escapeHtml(profile.family)}</span>`;
  } else {
    elements.selectedProfile.hidden = true;
  }
}

function renderDependencies(status) {
  const entries = [
    ['Packer', status.packer],
    ['PowerShell 7', status.powershell],
    ['Vagrant', status.vagrant],
  ];
  elements.host.textContent = status.host || 'Host não identificado';
  elements.dependencyList.innerHTML = entries.map(([name, value]) => `<span class="dependency-chip ${value.available ? 'ready' : 'missing'}" title="${escapeHtml(value.version || 'Não detectado')}">${escapeHtml(name)}${value.version ? ` · ${escapeHtml(value.version.replace(/^Packer\s*/i, 'v'))}` : ''}</span>`).join('');
  const ready = status.packer.available && status.powershell.available;
  elements.environmentDot.classList.toggle('ready', ready);
  elements.environmentDot.classList.toggle('error', !ready);
  elements.connection.classList.toggle('ok', ready);
  elements.connection.classList.toggle('error', !ready);
  elements.connection.querySelector('span').textContent = ready ? 'Host conectado' : 'Verifique os pré-requisitos';
  elements.publishCheckbox.disabled = !status.rclone.configured;
  elements.publishStatus.textContent = status.rclone.configured ? 'Conectado' : 'Configure o rclone';
  elements.publishStatus.classList.toggle('ready', status.rclone.configured);
  elements.publishStatus.classList.toggle('missing', !status.rclone.configured);
  elements.publishDescription.textContent = status.rclone.configured ? 'Envie a box e gere os metadados públicos.' : 'Configure o remote onedrive no rclone para habilitar.';
}

async function loadEnvironment() {
  const initialLoad = !state.status;
  elements.connection.classList.remove('ok', 'error');
  elements.connection.querySelector('span').textContent = 'Verificando ferramentas';
  try {
    const [status, catalog] = await Promise.all([request('/api/status'), request('/api/profiles')]);
    state.status = status;
    state.profiles = catalog.profiles;
    state.providers = catalog.providers;
    if (initialLoad) $('#catalog-namespace').value = status.catalogNamespace || 'silvestrini';
    if (initialLoad) elements.shortcutLabel.textContent = status.host === 'macOS' ? '⌘ K' : 'Ctrl K';
    renderDependencies(status);
    populateFamilyFilter();
    renderProfiles();
    renderProviders();
    updateSummary();
  } catch (error) {
    elements.connection.classList.add('error');
    elements.connection.querySelector('span').textContent = 'Serviço local indisponível';
    elements.environmentDot.classList.add('error');
    elements.dependencyList.innerHTML = `<span class="dependency-chip missing">${escapeHtml(error.message)}</span>`;
    elements.profileList.innerHTML = '<div class="empty-loading">Inicie o servidor local para carregar os perfis Bento.</div>';
  }
}

function setJobState(status) {
  const labels = { running: 'Executando', success: 'Concluído', failed: 'Falhou' };
  elements.jobState.className = `job-state ${status}`;
  elements.jobState.innerHTML = `<i></i><span>${labels[status] || status}</span>`;
  elements.progressBar.classList.toggle('running', status === 'running');
  elements.progressBar.classList.toggle('done', status === 'success');
  elements.terminalCaret.hidden = status !== 'running';
}

function appendTerminal(text) {
  const withoutAnsi = text.replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, '').replace(/\x1B\][^\x07]*(?:\x07|\x1B\\)/g, '');
  elements.terminalOutput.textContent += withoutAnsi;
  elements.terminal.scrollTop = elements.terminal.scrollHeight;
}

async function pollJob() {
  if (!state.jobId) return;
  try {
    const job = await request(`/api/jobs/${state.jobId}?offset=${state.logOffset}`);
    appendTerminal(job.log);
    state.logOffset = job.offset;
    setJobState(job.status);
    if (job.status === 'running') {
      state.pollTimer = window.setTimeout(pollJob, 850);
    } else {
      state.building = false;
      elements.buildButton.querySelector('span').textContent = 'Iniciar build';
      elements.buildButton.disabled = false;
      renderProviders();
      updateSummary();
      elements.buildTitle.textContent = job.status === 'success' ? 'Build concluído' : 'Build interrompido';
      elements.buildResult.hidden = false;
      elements.buildResult.className = `build-result ${job.status === 'failed' ? 'failed' : ''}`;
      elements.buildResult.innerHTML = job.status === 'success'
        ? `<span>Box criada. Confira o caminho e o Vagrantfile no log.</span><a href="/" id="new-build">Novo build</a>`
        : `<span>O processo de build terminou com código ${escapeHtml(job.exitCode)}. Revise o log acima.</span><a href="/" id="retry-build">Revisar seleção</a>`;
      $('#new-build')?.addEventListener('click', (event) => { event.preventDefault(); resetBuild(); });
      $('#retry-build')?.addEventListener('click', (event) => { event.preventDefault(); resetBuild(); });
      await loadEnvironment();
    }
  } catch (error) {
    appendTerminal(`\n[erro de acompanhamento] ${error.message}\n`);
    state.building = false;
    setJobState('failed');
  }
}

function resetBuild() {
  window.clearTimeout(state.pollTimer);
  state.jobId = null;
  state.logOffset = 0;
  elements.buildPanel.hidden = true;
  elements.terminalOutput.textContent = '';
  elements.buildResult.hidden = true;
  elements.buildTitle.textContent = 'Saída do build';
}

async function startBuild() {
  const profile = state.selectedProfile;
  const providers = [...state.selectedProviders];
  if (!profile || providers.length === 0 || state.building) return;
  state.building = true;
  elements.buildButton.disabled = true;
  elements.buildButton.querySelector('span').textContent = 'Iniciando…';
  elements.buildPanel.hidden = false;
  elements.buildResult.hidden = true;
  elements.buildTitle.textContent = `${profile.os} ${profile.version} · ${providers.length} provider${providers.length > 1 ? 's' : ''}`;
  elements.terminalOutput.textContent = '';
  elements.terminal.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setJobState('running');
  try {
    const result = await request('/api/build', { method: 'POST', body: JSON.stringify({ profileId: profile.id, providers, publish: elements.publishCheckbox.checked, catalogNamespace: $('#catalog-namespace').value.trim() }) });
    state.jobId = result.id;
    state.logOffset = 0;
    elements.buildButton.querySelector('span').textContent = 'Build em andamento';
    renderProviders();
    updateSummary();
    await pollJob();
  } catch (error) {
    state.building = false;
    elements.buildButton.querySelector('span').textContent = 'Iniciar build';
    elements.buildButton.disabled = false;
    setJobState('failed');
    appendTerminal(`[falha ao iniciar] ${error.message}\n`);
    elements.buildResult.hidden = false;
    elements.buildResult.className = 'build-result failed';
    elements.buildResult.textContent = error.message;
  }
}

elements.profileSearch.addEventListener('input', renderProfiles);
elements.familyFilter.addEventListener('change', () => {
  state.selectedFamily = elements.familyFilter.value;
  if (state.selectedFamily !== 'all') state.expandedFamilies.add(state.selectedFamily);
  clearSelectionIfFilteredOut();
  renderProfiles();
  renderProviders();
  updateSummary();
});
elements.architectureFilter.querySelectorAll('[data-architecture]').forEach((button) => button.addEventListener('click', () => {
  state.selectedArchitecture = button.dataset.architecture;
  clearSelectionIfFilteredOut();
  elements.architectureFilter.querySelectorAll('[data-architecture]').forEach((option) => {
    const active = option === button;
    option.classList.toggle('active', active);
    option.setAttribute('aria-pressed', String(active));
  });
  renderProfiles();
  renderProviders();
  updateSummary();
}));
elements.selectCompatible.addEventListener('click', () => {
  if (!state.selectedProfile) return;
  state.selectedProviders = new Set(state.selectedProfile.providers.filter((provider) => provider.supported && provider.installed).map((provider) => provider.id));
  renderProviders();
  updateSummary();
});
elements.buildButton.addEventListener('click', startBuild);
$('#refresh-button').addEventListener('click', loadEnvironment);
$('#copy-log').addEventListener('click', async () => {
  await navigator.clipboard.writeText(elements.terminalOutput.textContent);
  $('#copy-log').textContent = 'Copiado';
  window.setTimeout(() => { $('#copy-log').textContent = 'Copiar log'; }, 1500);
});
document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    elements.profileSearch.focus();
  }
  if (event.key === 'Enter' && !['INPUT', 'BUTTON'].includes(document.activeElement.tagName) && !elements.buildButton.disabled) startBuild();
});

loadEnvironment();
