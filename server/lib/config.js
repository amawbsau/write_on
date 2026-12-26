'use strict';

// The server's settings, from the environment, checked once at start (docs/adr/0006). Every
// problem is reported together, so a deploy is fixed in one go.
var path = require('node:path');
var parseKeys = require('./encryption.js').parseKeys;

var DEFAULT_PAGE = path.resolve(__dirname, '..', '..', 'write_on.html');
var DEFAULT_DRAWING = path.resolve(__dirname, '..', '..', 'drawing');
var DEFAULT_DATA = path.resolve(__dirname, '..', 'data');
var PROVIDERS = ['passkey', 'oidc'];
var LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

function parsePort(raw, problems) {
  var text = raw === undefined ? '8080' : String(raw);
  var port = /^\d{1,5}$/.test(text) ? Number(text) : NaN;
  if (!(port >= 0 && port <= 65535)) {
    problems.push('PORT must be a whole number from 0 to 65535 (0: any free port), not "' + text + '"');
    return 8080;
  }
  return port;
}

/** A URL that is only an origin: http(s), no path, query, fragment or user. */
function isBareOrigin(url) {
  var extras = [url.search, url.hash, url.username, url.password].join('');
  return /^https?:$/.test(url.protocol) && url.pathname === '/' && extras === '';
}

/** The origin passkeys and cookies are bound to: scheme, host and port, nothing more. */
function parseOrigin(raw, port, production, problems) {
  if (raw === undefined) {
    if (production) problems.push('WRITE_ON_ORIGIN must be set in production, e.g. https://keepwriti.ng');
    return 'http://localhost:' + port;
  }
  var url = URL.canParse(raw) ? new URL(raw) : null;
  if (!url || !isBareOrigin(url)) {
    problems.push('WRITE_ON_ORIGIN must be an origin such as https://keepwriti.ng, not "' + raw + '"');
    return raw;
  }
  if (url.protocol === 'http:' && LOCAL_HOSTS.indexOf(url.hostname) === -1) {
    problems.push('WRITE_ON_ORIGIN must use https (passkeys need it), except for localhost: "' + raw + '"');
  }
  return url.origin;
}

/** Where the database lives: required in production, so data never lands in the image. */
function parseDataDir(raw, production, problems) {
  if (raw) return path.resolve(raw);
  if (production) problems.push('WRITE_ON_DATA_DIR must be set in production, e.g. /var/lib/write_on');
  return DEFAULT_DATA;
}

/**
 * The keys drafts are sealed with (encryption.js): required in production; locally, null, and
 * main.js keeps keys beside the database instead. A problem never repeats a key.
 */
function parseDraftKeys(raw, production, problems) {
  if (raw === undefined || raw === '') {
    if (production) problems.push('WRITE_ON_DRAFT_KEYS must be set in production (server/README.md, "Encryption at rest")');
    return null;
  }
  try {
    return parseKeys(raw);
  } catch (err) {
    problems.push(err.message);
    return null;
  }
}

/**
 * The keys stored AI keys are sealed with (docs/adr/0006, section 7; ai-keys.js): required in
 * production and never one of the drafts keys; locally, null, and keys of their own beside the
 * database. A problem never repeats a key.
 */
function parseAiKeys(raw, production, draftKeys, problems) {
  if (raw === undefined || raw === '') {
    if (production) problems.push('WRITE_ON_AI_KEYS must be set in production (server/README.md, "Stored AI keys")');
    return null;
  }
  try {
    var keys = parseKeys(raw, 'WRITE_ON_AI_KEYS');
    var drafts = draftKeys ? Object.values(draftKeys.byId) : [];
    Object.keys(keys.byId).forEach(function (id) {
      if (drafts.some(function (key) { return key.equals(keys.byId[id]); })) {
        throw new Error('WRITE_ON_AI_KEYS key "' + id + '" is also a drafts key: give AI keys a key of their own');
      }
    });
    return keys;
  } catch (err) {
    problems.push(err.message);
    return null;
  }
}

/** The sign-in provider (docs/adr/0006, decision 4) and, for OIDC, Authentik's settings. */
function parseProvider(env, problems) {
  var name = env.WRITE_ON_AUTH_PROVIDER || 'passkey';
  if (PROVIDERS.indexOf(name) === -1) problems.push('WRITE_ON_AUTH_PROVIDER must be passkey or oidc, not "' + name + '"');
  var oidc = { issuer: env.WRITE_ON_OIDC_ISSUER || '', clientId: env.WRITE_ON_OIDC_CLIENT_ID || '' };
  if (name === 'oidc' && !(/^https:\/\//.test(oidc.issuer) && oidc.clientId)) {
    problems.push('WRITE_ON_AUTH_PROVIDER=oidc needs WRITE_ON_OIDC_ISSUER (https) and WRITE_ON_OIDC_CLIENT_ID');
  }
  return { name: name, oidc: oidc };
}

/** A whole number of at least 1 from the setting `name`; unset or empty (as Compose passes an unset one), `usual`. */
function parseCount(env, name, usual, problems) {
  var text = env[name] ? String(env[name]) : String(usual);
  if (!/^[1-9]\d{0,8}$/.test(text)) problems.push(name + ' must be a whole number from 1, not "' + text + '"');
  return Number(text);
}

/** Where backup.js puts backups, and /api/health/backup looks for them: beside the data directory unless set. */
function backupDir(env, dataDir) {
  return env.WRITE_ON_BACKUP_DIR ? path.resolve(env.WRITE_ON_BACKUP_DIR) : path.join(path.dirname(dataDir), 'backups');
}

var DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
var TRAEFIK_NAME = /^[A-Za-z0-9][A-Za-z0-9_.@-]*$/;
var PAGES_NAMES = [['entrypoint', 'WRITE_ON_PAGES_ENTRYPOINT', 'websecure'], ['resolver', 'WRITE_ON_PAGES_RESOLVER', 'letsencrypt'],
  ['service', 'WRITE_ON_PAGES_SERVICE', 'write_on@docker']];

/** The pages domain: a bare host of two labels or more (or localhost) that is the origin's host or a parent of it. */
function parsePagesDomain(raw, origin, problems) {
  var domain = raw.toLowerCase();
  var host = URL.canParse(origin) ? new URL(origin).hostname : '';
  var ok = (domain === 'localhost' || DOMAIN.test(domain)) && (host === domain || host.endsWith('.' + domain));
  if (!ok) problems.push('WRITE_ON_PAGES_DOMAIN must be a host name that is the origin\'s host or a parent of it, e.g. keepwriti.ng, not "' + raw + '"');
  return domain;
}

/**
 * Writers' subdomains (docs/adr/0029): off (null) until WRITE_ON_PAGES_DOMAIN is set; then the domain, the mode
 * (per-host certificates, or one wildcard) and the Traefik names its routers use.
 */
function parsePages(env, origin, problems) {
  if (!env.WRITE_ON_PAGES_DOMAIN) return null;
  var pages = { domain: parsePagesDomain(env.WRITE_ON_PAGES_DOMAIN, origin, problems), mode: env.WRITE_ON_PAGES_MODE || 'per-host' };
  if (['per-host', 'wildcard'].indexOf(pages.mode) === -1) problems.push('WRITE_ON_PAGES_MODE must be per-host or wildcard, not "' + pages.mode + '"');
  PAGES_NAMES.forEach(function (n) {
    var value = env[n[1]] === undefined ? n[2] : env[n[1]];
    if (!TRAEFIK_NAME.test(value)) problems.push(n[1] + ' must be a Traefik name (letters, digits, - _ . @), not "' + value + '"');
    pages[n[0]] = value;
  });
  return pages;
}

/** The port Traefik's HTTP provider reads the writers' hosts from: its own, never the public one; only with a pages domain. */
function parseProviderPort(raw, port, pages, problems) {
  if (raw === undefined || raw === '') return null;
  if (!pages) problems.push('WRITE_ON_PROVIDER_PORT needs WRITE_ON_PAGES_DOMAIN: without writers\' subdomains there is nothing to provide');
  var text = String(raw);
  var value = /^\d{1,5}$/.test(text) ? Number(text) : NaN;
  if (!(value >= 0 && value <= 65535) || (value !== 0 && value === port)) {
    problems.push('WRITE_ON_PROVIDER_PORT must be a port of its own (0 to 65535, not PORT), not "' + text + '"');
  }
  return value;
}

/** The settings from an environment (process.env, or a plain object in tests). */
function loadConfig(env) {
  var problems = [];
  var production = env.NODE_ENV === 'production';
  var port = parsePort(env.PORT, problems);
  var origin = parseOrigin(env.WRITE_ON_ORIGIN, port, production, problems);
  var provider = parseProvider(env, problems);
  var draftKeys = parseDraftKeys(env.WRITE_ON_DRAFT_KEYS, production, problems);
  var pages = parsePages(env, origin, problems);
  var dataDir = parseDataDir(env.WRITE_ON_DATA_DIR, production, problems);
  var config = {
    port: port,
    host: env.HOST || '127.0.0.1',
    origin: origin,
    rpId: URL.canParse(origin) ? new URL(origin).hostname : '',
    page: env.WRITE_ON_PAGE || DEFAULT_PAGE,
    // The drawing bundle's folder (docs/adr/0044, drawing-files.js); absent, drawings can't be edited here.
    drawing: path.resolve(env.WRITE_ON_DRAWING || DEFAULT_DRAWING),
    dataDir: dataDir,
    backupDir: backupDir(env, dataDir),
    // What one writer may send and store (docs/adr/0085): saves of drafts a minute, and bytes of drafts, history and pictures.
    savesPerMinute: parseCount(env, 'WRITE_ON_SAVES_PER_MINUTE', 240, problems),
    writerStorage: parseCount(env, 'WRITE_ON_WRITER_STORAGE_MB', 5120, problems) * 1048576,
    authProvider: provider.name,
    oidc: provider.oidc,
    trustProxy: env.WRITE_ON_TRUST_PROXY === '1',
    production: production,
    draftKeys: draftKeys,
    aiKeys: parseAiKeys(env.WRITE_ON_AI_KEYS, production, draftKeys, problems),
    // The compile worker's socket (pdf-worker.js); without it the hosted app offers no PDF.
    pdfSocket: env.WRITE_ON_PDF_SOCKET ? path.resolve(env.WRITE_ON_PDF_SOCKET) : null,
    pages: pages,
    providerPort: parseProviderPort(env.WRITE_ON_PROVIDER_PORT, port, pages, problems)
  };
  if (problems.length) throw new Error('The server\'s settings need fixing:\n- ' + problems.join('\n- '));
  return config;
}

module.exports = { loadConfig: loadConfig };
