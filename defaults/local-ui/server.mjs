import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { access, readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultsRoot = path.resolve(here, '..');
const projectRoot = path.resolve(defaultsRoot, '..');
const publicRoot = path.join(here, 'public');
const bentoRoot = path.resolve(process.env.BENTO_PATH || path.join(defaultsRoot, 'bento'));
const profilesRoot = path.join(bentoRoot, 'os_pkrvars');
const buildScript = path.join(defaultsRoot, 'build.ps1');
const port = Number(process.env.VAGRANT_HUB_PORT || 4179);
const defaultCatalogNamespace = process.env.VAGRANT_HUB_CATALOG_NAMESPACE || 'silvestrini';
const pwsh = process.env.PWSH_PATH || (process.platform === 'win32' ? 'pwsh.exe' : 'pwsh');
const maxLogLength = 1_500_000;
const jobs = new Map();
let activeJobId = null;

const providerDefinitions = [
  { id: 'virtualbox', name: 'VirtualBox', targets: ['virtualbox-iso.vm', 'virtualbox-ovf.vm'], hosts: ['win32', 'linux', 'darwin'], tool: ['VBoxManage', 'VBoxManage.exe'], color: 'blue', plugin: null },
  { id: 'vmware', name: 'VMware Workstation / Fusion', targets: ['vmware-iso.vm'], hosts: ['win32', 'linux', 'darwin'], tool: ['vmrun', 'vmrun.exe'], color: 'orange', plugin: null },
  { id: 'parallels', name: 'Parallels Desktop Pro', targets: ['parallels-iso.vm', 'parallels-ipsw.vm'], hosts: ['darwin'], tool: ['prlctl'], color: 'cyan', plugin: 'vagrant-parallels' },
  { id: 'utm', name: 'UTM', targets: ['utm-iso.vm'], hosts: ['darwin'], tool: ['utmctl'], color: 'purple', plugin: 'vagrant_utm' },
  { id: 'qemu', name: 'QEMU', targets: ['qemu.vm'], hosts: ['win32', 'linux', 'darwin'], tool: ['qemu-system-x86_64', 'qemu-system-aarch64', 'qemu-system-x86_64.exe', 'qemu-system-aarch64.exe'], color: 'green', plugin: 'vagrant-qemu', experimental: true },
  { id: 'hyperv', name: 'Hyper-V', targets: ['hyperv-iso.vm'], hosts: ['win32'], tool: [], color: 'pink', plugin: null, experimental: true },
];
const defaultTargets = ['parallels-iso.vm', 'qemu.vm', 'utm-iso.vm', 'virtualbox-iso.vm', 'vmware-iso.vm', 'hyperv-iso.vm'];
const hostNames = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' };

function run(command, args, timeout = 1800) {
  const result = spawnSync(command, args, { encoding: 'utf8', timeout, windowsHide: true });
  return { available: !result.error && result.status === 0, output: `${result.stdout || ''}${result.stderr || ''}`.trim(), error: result.error?.message };
}

function commandAvailable(names) {
  return names.some((name) => {
    const locator = process.platform === 'win32' ? 'where.exe' : 'which';
    const result = spawnSync(locator, [name], { encoding: 'utf8', timeout: 1000, windowsHide: true, stdio: 'ignore' });
    return !result.error && result.status === 0;
  });
}

async function providerInstalled(provider) {
  if (provider.id === 'hyperv') return process.platform === 'win32' && run(pwsh, ['-NoProfile', '-Command', 'if (Get-Command Get-VM -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }'], 2500).available;
  if (commandAvailable(provider.tool)) return true;
  const fallbackPaths = {
    virtualbox: ['C:\\Program Files\\Oracle\\VirtualBox\\VBoxManage.exe', 'C:\\Program Files (x86)\\Oracle\\VirtualBox\\VBoxManage.exe', '/Applications/VirtualBox.app/Contents/MacOS/VBoxManage'],
    vmware: ['C:\\Program Files\\VMware\\VMware Workstation\\vmrun.exe', 'C:\\Program Files (x86)\\VMware\\VMware Workstation\\vmrun.exe', '/Applications/VMware Fusion.app/Contents/Library/vmrun'],
    utm: ['/Applications/UTM.app/Contents/MacOS/utmctl', '/Applications/UTM.app'],
  };
  const fallbacks = fallbackPaths[provider.id] || [];
  for (const candidate of fallbacks) {
    try { await access(candidate); return true; } catch { /* try next known install location */ }
  }
  return false;
}

async function getProfiles() {
  const installedProviders = await Promise.all(providerDefinitions.map((provider) => providerInstalled(provider)));
  const families = await readdir(profilesRoot, { withFileTypes: true });
  const files = [];
  for (const family of families.filter((entry) => entry.isDirectory())) {
    const folder = path.join(profilesRoot, family.name);
    const entries = await readdir(folder, { withFileTypes: true });
    for (const entry of entries.filter((item) => item.isFile() && item.name.endsWith('.pkrvars.hcl'))) {
      files.push({ id: `${family.name}/${entry.name}`, family: family.name, name: entry.name, fullPath: path.join(folder, entry.name) });
    }
  }
  files.sort((a, b) => a.family.localeCompare(b.family) || a.name.localeCompare(b.name));

  return Promise.all(files.map(async (file) => {
    const text = await readFile(file.fullPath, 'utf8');
    const value = (key) => text.match(new RegExp(`^\\s*${key}\\s*=\\s*"([^"]+)"`, 'm'))?.[1] || '';
    const sourceList = text.match(/^\s*sources_enabled\s*=\s*\[([\s\S]*?)\]/m)?.[1];
    const targets = sourceList
      ? [...sourceList.matchAll(/source\.([\w-]+\.vm)/g)].map((match) => match[1])
      : defaultTargets;
    const providerStates = providerDefinitions.map((provider, index) => {
      const target = provider.targets.find((candidate) => targets.includes(candidate));
      const hostSupported = provider.hosts.includes(process.platform);
      const installed = installedProviders[index];
      return {
        id: provider.id,
        name: provider.name,
        target: target || null,
        supported: Boolean(target && hostSupported),
        reason: !target ? 'Indisponível neste perfil Bento' : !hostSupported ? `Requer ${provider.hosts.map((host) => hostNames[host]).join(', ')}` : !installed ? 'Hypervisor não detectado neste host' : null,
        installed,
        experimental: Boolean(provider.experimental),
        color: provider.color,
      };
    });
    return {
      id: file.id,
      family: file.family,
      file: file.name,
      os: value('os_name'),
      version: value('os_version'),
      architecture: value('os_arch'),
      providers: providerStates,
    };
  }));
}

async function getStatus() {
  const [bentoExists, scriptExists] = await Promise.all([
    access(profilesRoot).then(() => true, () => false),
    access(buildScript).then(() => true, () => false),
  ]);
  const powershell = run(pwsh, ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()'], 3000);
  const packer = run('packer', ['version'], 3000);
  const vagrant = run('vagrant', ['--version'], 3000);
  const rclone = run('rclone', ['listremotes'], 3000);
  const remotes = rclone.output.split(/\r?\n/).map((line) => line.trim());
  return {
    host: hostNames[process.platform] || process.platform,
    catalogNamespace: defaultCatalogNamespace,
    bento: bentoExists,
    buildScript: scriptExists,
    powershell: { available: powershell.available, version: powershell.output.split(/\r?\n/)[0] || null },
    packer: { available: packer.available, version: packer.output.split(/\r?\n/)[0] || null },
    vagrant: { available: vagrant.available, version: vagrant.output.split(/\r?\n/)[0] || null },
    rclone: { available: rclone.available, configured: rclone.available && remotes.includes('onedrive:'), remote: 'onedrive' },
    activeJob: activeJobId,
  };
}

function json(response, status, body) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  response.end(JSON.stringify(body));
}

async function readJson(request) {
  let raw = '';
  for await (const chunk of request) {
    raw += chunk;
    if (raw.length > 20_000) throw new Error('Request body is too large.');
  }
  return JSON.parse(raw || '{}');
}

function appendLog(job, chunk) {
  job.log += chunk;
  if (job.log.length > maxLogLength) {
    const trimLength = job.log.length - maxLogLength;
    job.log = job.log.slice(trimLength);
    job.logStart += trimLength;
  }
  job.updatedAt = new Date().toISOString();
}

async function startBuild(request, response) {
  const body = await readJson(request);
  const profileId = String(body.profileId || '');
  const providerIds = Array.isArray(body.providers) ? [...new Set(body.providers.map(String))] : [];
  const publish = body.publish === true;
  const catalogNamespace = String(body.catalogNamespace || defaultCatalogNamespace);
  if (activeJobId) return json(response, 409, { error: 'Já existe um build em execução.' });
  if (!profileId || providerIds.length === 0 || providerIds.some((id) => !providerDefinitions.some((provider) => provider.id === id))) {
    return json(response, 400, { error: 'Selecione um perfil Bento e ao menos um provider válido.' });
  }
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(catalogNamespace)) return json(response, 400, { error: 'O namespace deve conter apenas letras, números, hífen ou sublinhado.' });
  const profiles = await getProfiles();
  const selectedProfile = profiles.find((profile) => profile.id === profileId);
  if (!selectedProfile) return json(response, 400, { error: 'O perfil não existe no checkout atual do Bento.' });
  const providerById = new Map(selectedProfile.providers.map((provider) => [provider.id, provider]));
  const invalidProvider = providerIds.find((id) => !providerById.get(id)?.supported || !providerById.get(id)?.installed);
  if (invalidProvider) {
    const choice = providerById.get(invalidProvider);
    return json(response, 400, { error: `${choice.name}: ${choice.reason || 'provider incompatível com este perfil ou host'}.` });
  }
  if (publish) {
    const status = await getStatus();
    if (!status.rclone.configured) return json(response, 400, { error: 'Configure o rclone com um remote chamado onedrive antes de publicar.' });
  }

  const id = randomUUID();
  const job = { id, status: 'running', log: '', logStart: 0, exitCode: null, startedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), profileId, providers: providerIds, publish };
  jobs.set(id, job);
  activeJobId = id;
  const powershellCheck = run(pwsh, ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()'], 3000);
  if (!powershellCheck.available) {
    activeJobId = null;
    jobs.delete(id);
    return json(response, 503, { error: 'PowerShell 7 (pwsh) não foi encontrado. Instale-o para iniciar o build multiplataforma.' });
  }
  const args = ['-NoLogo', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', buildScript, '-BentoPath', bentoRoot, '-CatalogNamespace', catalogNamespace, '-ProfileId', profileId, '-ProviderIds', providerIds.join(','), '-NonInteractive'];
  if (publish) args.push('-Publish');
  appendLog(job, `$ pwsh ${args.slice(0, 6).join(' ')} -ProfileId ${profileId} -ProviderIds "${providerIds.join(',')}" ${publish ? '-Publish' : ''}\n`);
  const child = spawn(pwsh, args, { cwd: projectRoot, windowsHide: true, env: { ...process.env, PACKER_LOG: '1' } });
  child.stdout.setEncoding('utf8').on('data', (chunk) => appendLog(job, chunk));
  child.stderr.setEncoding('utf8').on('data', (chunk) => appendLog(job, chunk));
  child.on('error', (error) => {
    appendLog(job, `\n[erro ao iniciar PowerShell] ${error.message}\n`);
    job.status = 'failed';
    job.exitCode = -1;
    activeJobId = null;
  });
  child.on('close', (code) => {
    job.exitCode = code;
    job.status = code === 0 ? 'success' : 'failed';
    job.finishedAt = new Date().toISOString();
    activeJobId = null;
  });
  while (jobs.size > 8) {
    const oldest = jobs.keys().next().value;
    if (oldest === activeJobId) break;
    jobs.delete(oldest);
  }
  return json(response, 202, { id, status: job.status });
}

async function serveStatic(pathname, response) {
  const relative = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
  const filePath = path.resolve(publicRoot, relative);
  if (!filePath.startsWith(`${publicRoot}${path.sep}`)) return json(response, 403, { error: 'Forbidden' });
  let info;
  try { info = await stat(filePath); } catch { return json(response, 404, { error: 'Not found' }); }
  if (!info.isFile()) return json(response, 404, { error: 'Not found' });
  const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
  response.writeHead(200, { 'content-type': types[path.extname(filePath)] || 'application/octet-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  response.end(await readFile(filePath));
}

const server = createServer(async (request, response) => {
  const host = request.headers.host || '';
  if (!/^(localhost|127\.0\.0\.1):\d+$/.test(host)) return json(response, 403, { error: 'A interface local aceita apenas conexões localhost.' });
  let url;
  try { url = new URL(request.url || '/', `http://${host}`); } catch { return json(response, 400, { error: 'Invalid URL' }); }
  try {
    if (request.method === 'GET' && url.pathname === '/api/status') return json(response, 200, await getStatus());
    if (request.method === 'GET' && url.pathname === '/api/profiles') return json(response, 200, { profiles: await getProfiles(), providers: providerDefinitions.map(({ id, name, experimental }) => ({ id, name, experimental })) });
    if (request.method === 'POST' && url.pathname === '/api/build') return await startBuild(request, response);
    const jobMatch = url.pathname.match(/^\/api\/jobs\/([\da-f-]+)$/i);
    if (request.method === 'GET' && jobMatch) {
      const job = jobs.get(jobMatch[1]);
      if (!job) return json(response, 404, { error: 'Build not found' });
      const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));
      const actualOffset = Math.max(0, offset - job.logStart);
      return json(response, 200, { id: job.id, status: job.status, log: job.log.slice(actualOffset), offset: job.logStart + job.log.length, exitCode: job.exitCode, startedAt: job.startedAt, finishedAt: job.finishedAt, profileId: job.profileId, providers: job.providers, publish: job.publish });
    }
    if (request.method === 'GET') return await serveStatic(url.pathname, response);
    return json(response, 405, { error: 'Method not allowed' });
  } catch (error) {
    if (!response.headersSent) json(response, 500, { error: error.message });
    else response.destroy(error);
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Vagrant Hub Studio disponível em http://127.0.0.1:${port}`);
  console.log(`Projeto: ${projectRoot}`);
  console.log(`Bento: ${bentoRoot}`);
});
