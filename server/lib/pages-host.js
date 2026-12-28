'use strict';

// Writers' subdomains (issue #175, SD1; docs/adr/0029). With a pages domain set
// (WRITE_ON_PAGES_DOMAIN, config.js), jane.<domain> is @jane's pages, index, feed and images, and
// nothing else. This module is the pure part: which writer a request's Host names, which @names may
// have a subdomain, the addresses of a writer's pages, and the dynamic configuration Traefik's HTTP
// provider reads (one router a name in use, or one for every subdomain with a wildcard certificate).
// Every host it writes is a stored @name that passed hasSubdomain() and the configured domain: never
// anything from a request.

// Host names that are, or may become, the site's own, or that mislead (mail, name servers, mail
// clients' discovery): never a writer's subdomain, and refused as an @name (pages.js).
var RESERVED_HOSTS = ['www', 'app', 'api', 'admin', 'mail', 'email', 'webmail', 'smtp', 'imap', 'pop', 'pop3', 'mx',
  'ftp', 'sftp', 'ssh', 'vpn', 'help', 'support', 'status', 'blog', 'docs', 'static', 'assets', 'cdn', 'media',
  'images', 'img', 'fonts', 'ns', 'ns1', 'ns2', 'ns3', 'ns4', 'dns', 'autoconfig', 'autodiscover', 'wpad', 'isatap',
  'localhost', 'auth', 'sso', 'id', 'oauth', 'login', 'traefik', 'dev', 'staging', 'test', 'beta', 'pages', 'feeds',
  'mta-sts', 'dmarc', 'dkim', 'spf'];
// A host name's label as Let's Encrypt certifies it: letters, digits and inner hyphens, at most 63, and no
// "--" in the third and fourth places, which IDNA keeps for xn-- (Punycode) labels.
var LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
var HOST = /^([^:]*?)\.?(?::\d{1,5})?$/;

/** Whether an @name may have a subdomain of its own. */
function hasSubdomain(name) {
  return typeof name === 'string' && LABEL.test(name) && name.slice(2, 4) !== '--' && RESERVED_HOSTS.indexOf(name) === -1;
}

/** A Host header's host name, lower case, without its port or a final dot: '' if it isn't one. */
function hostName(header) {
  var m = HOST.exec(String(header || '').toLowerCase());
  return m ? m[1] : '';
}

/**
 * What a request's Host puts in front of the pages domain ('jane' for jane.keepwriti.ng; 'a.jane' for a deeper
 * host, which hasSubdomain() refuses), or null for the main host's routes: off, the origin's own host, the
 * domain itself, or a host outside it.
 */
function labelOf(header, pages, origin) {
  if (!pages) return null;
  var host = hostName(header);
  var suffix = '.' + pages.domain;
  if (host === new URL(origin).hostname || !host.endsWith(suffix)) return null;
  return host.slice(0, -suffix.length);
}

/** How a writer's subdomain is written, around their @name: the origin's scheme before it, the pages domain and the origin's port after. */
function siteFor(pages, origin) {
  var url = new URL(origin);
  return { before: url.protocol + '//', after: '.' + pages.domain + (url.port ? ':' + url.port : '') };
}

/** A writer's site: their subdomain (the origin's scheme and port) when on and theirs may be one, else /@name on the origin. */
function siteOf(name, pages, origin) {
  if (!pages || !hasSubdomain(name)) return origin + '/@' + name;
  var around = siteFor(pages, origin);
  return around.before + name + around.after;
}

/** A public path on the main host (/@name, /@name/rest) as the address it has now. */
function addressOf(path, pages, origin) {
  var m = /^\/@([a-z0-9-]+)(\/.*)?$/.exec(path);
  var site = siteOf(m[1], pages, origin);
  return site === origin + '/@' + m[1] ? origin + path : site + (m[2] || '/');
}

/** Where a writer's pages link to each other: '' at the root of their subdomain, else /@name. */
function homeOf(name, pages) {
  return pages && hasSubdomain(name) ? '' : '/@' + name;
}

function router(rule, pages, tls) {
  return { rule: rule, entryPoints: [pages.entrypoint], service: pages.service, priority: 1, tls: tls };
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Traefik's dynamic configuration (its HTTP provider): per-host, a router for each name in use that may have
 * a subdomain, so a certificate is asked only for those; wildcard, one router for every subdomain and the
 * wildcard certificate. Priority 1, so any other router of Traefik's for the same host wins.
 */
function providerConfig(names, pages) {
  var routers = {};
  if (pages.mode === 'wildcard') {
    routers['write-on-pages'] = router('HostRegexp(`^[a-z0-9-]+\\.' + escapeRegExp(pages.domain) + '$`)', pages,
      { certResolver: pages.resolver, domains: [{ main: '*.' + pages.domain }] });
  } else {
    names.filter(hasSubdomain).sort().forEach(function (name) {
      routers['write-on-page-' + name] = router('Host(`' + name + '.' + pages.domain + '`)', pages, { certResolver: pages.resolver });
    });
  }
  return { http: { routers: routers } };
}

module.exports = {
  RESERVED_HOSTS: RESERVED_HOSTS, hasSubdomain: hasSubdomain, labelOf: labelOf, siteFor: siteFor, siteOf: siteOf, addressOf: addressOf,
  homeOf: homeOf, providerConfig: providerConfig
};
