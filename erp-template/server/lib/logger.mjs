const LEVELS = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 99,
};

function currentLevel() {
  const raw = String(process.env.LOG_LEVEL || 'info').toLowerCase();
  return LEVELS[raw] ?? LEVELS.info;
}

export function logEvent(level, payload) {
  const numeric = LEVELS[level] ?? LEVELS.info;
  if (numeric < currentLevel()) return;

  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    ...payload,
  });

  if (numeric >= LEVELS.error) {
    process.stderr.write(line + '\n');
  } else {
    process.stdout.write(line + '\n');
  }
}

export function logRequest({ reqId, method, path, status, ms, user = null }) {
  const level = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info';
  logEvent(level, { reqId, method, path, status, ms, user });
}
