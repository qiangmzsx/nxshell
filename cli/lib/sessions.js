const { loadSessions } = require('./storage');

function normalizeProtocol(config) {
  const protocol = String((config && config.protocal) || '').toLowerCase();
  const sessType = String((config && config.sessType) || '').toLowerCase();
  if (protocol === 'localshell' || sessType === 'localshell') {
    return 'localshell';
  }
  if (protocol === 'ssh' || sessType === 'ssh' || sessType === 'shell') {
    return 'ssh';
  }
  return protocol || sessType || 'unknown';
}

function getTarget(config, protocol) {
  if (!config) return '';
  if (protocol === 'ssh') {
    const host = config.hostAddress || '';
    const port = Number(config.hostPort) || 22;
    return host ? `${host}:${port}` : '';
  }
  if (protocol === 'localshell') {
    return 'local';
  }
  if (protocol === 'telnet') {
    const host = config.hostAddress || '';
    const port = Number(config.hostTelnetPort) || 23;
    return host ? `${host}:${port}` : '';
  }
  if (protocol === 'serialport' || protocol === 'serial') {
    return config.port || '';
  }
  if (protocol === 'vnc') {
    const host = config.hostAddress || '';
    const port = Number(config.hostVncPort) || 5900;
    return host ? `${host}:${port}` : '';
  }
  return config.hostAddress || '';
}

function flattenSessionTree(tree, folderPath = [], output = []) {
  if (!Array.isArray(tree)) return output;
  for (const item of tree) {
    if (!item) continue;
    const name = String(item.name || '');
    if (item.type === 'folder') {
      flattenSessionTree(item.subSessions, [...folderPath, name].filter(Boolean), output);
      continue;
    }
    const config = item.config || {};
    const protocol = normalizeProtocol(config);
    const sessionPath = [...folderPath, name].filter(Boolean).join('/');
    const publicInfo = {
      id: item.uuid || '',
      name,
      path: sessionPath,
      folder: folderPath.join('/'),
      protocol,
      sessType: config.sessType || '',
      host: config.hostAddress || '',
      port: protocol === 'ssh'
        ? Number(config.hostPort) || 22
        : protocol === 'telnet'
          ? Number(config.hostTelnetPort) || 23
          : protocol === 'serialport' || protocol === 'serial'
            ? config.port || ''
            : protocol === 'vnc'
              ? Number(config.hostVncPort) || 5900
              : '',
      target: getTarget(config, protocol),
      username: config.username || '',
      authType: config.authType || '',
      osType: config.osType || '',
      description: item.description || '',
      supported: protocol === 'ssh' || protocol === 'localshell',
    };
    output.push({ publicInfo, rawConfig: config, item });
  }
  return output;
}

function listSessionRecords(sessions) {
  return flattenSessionTree(sessions || loadSessions());
}

function publicSessionList(sessions) {
  return listSessionRecords(sessions).map((record) => record.publicInfo);
}

function formatCandidates(records) {
  return records
    .slice(0, 20)
    .map((record) => `  - ${record.publicInfo.path || record.publicInfo.name} (${record.publicInfo.protocol}, id=${record.publicInfo.id})`)
    .join('\n');
}

function resolveSession(query, sessions) {
  const records = listSessionRecords(sessions);
  const q = String(query || '').trim();
  if (!q) {
    throw new Error('Session identifier is required');
  }

  const lower = q.toLowerCase();
  const exact = records.filter((record) => {
    const info = record.publicInfo;
    return info.id === q
      || info.path.toLowerCase() === lower
      || info.name.toLowerCase() === lower;
  });

  let matches = exact;
  if (matches.length === 0) {
    matches = records.filter((record) => {
      const info = record.publicInfo;
      return info.id.toLowerCase().includes(lower)
        || info.path.toLowerCase().includes(lower)
        || info.name.toLowerCase().includes(lower)
        || info.target.toLowerCase().includes(lower);
    });
  }

  if (matches.length === 1) {
    return matches[0];
  }
  if (matches.length > 1) {
    throw new Error(`Session "${q}" is ambiguous. Matches:\n${formatCandidates(matches)}`);
  }
  if (records.length === 0) {
    throw new Error('No saved sessions found in NxShell config');
  }
  throw new Error(`Session "${q}" not found. Available sessions:\n${formatCandidates(records)}`);
}

function filterSessionRecords(records, filters = {}) {
  const query = filters.query ? String(filters.query).toLowerCase() : '';
  const protocol = filters.protocol ? String(filters.protocol).toLowerCase() : '';
  return records.filter((record) => {
    const info = record.publicInfo;
    if (protocol && info.protocol.toLowerCase() !== protocol) return false;
    if (!query) return true;
    return info.name.toLowerCase().includes(query)
      || info.path.toLowerCase().includes(query)
      || info.target.toLowerCase().includes(query)
      || info.username.toLowerCase().includes(query)
      || info.id.toLowerCase().includes(query);
  });
}

module.exports = {
  normalizeProtocol,
  flattenSessionTree,
  listSessionRecords,
  publicSessionList,
  resolveSession,
  filterSessionRecords,
};
