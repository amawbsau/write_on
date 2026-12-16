'use strict';

// Writers' subdomains (issue #175, SD1): which host a request is for, which @names may have a
// subdomain, the addresses of a writer's pages, and the dynamic configuration Traefik's HTTP
// provider reads. The "security:" tests: no Host header makes a name or a host outside the
// configured pages domain, and the provider only ever names hosts under it.
var test = require('node:test');
var assert = require('node:assert/strict');
var hosts = require('../lib/pages-host.js');

var ON = { domain: 'keepwriti.ng', mode: 'per-host', entrypoint: 'websecure', resolver: 'letsencrypt', service: 'write_on@docker' };
var ORIGIN = 'https://keepwriti.ng';

test('a host under the pages domain gives what is in front of it; a host outside it gives null', function () {
  assert.equal(hosts.labelOf('jane.keepwriti.ng', ON, ORIGIN), 'jane');
  assert.equal(hosts.labelOf('Jane.KeepWriti.ng', ON, ORIGIN), 'jane');
  assert.equal(hosts.labelOf('jane.keepwriti.ng.', ON, ORIGIN), 'jane');
  assert.equal(hosts.labelOf('jane.keepwriti.ng:443', ON, ORIGIN), 'jane');
  assert.equal(hosts.labelOf('www.keepwriti.ng', ON, ORIGIN), 'www');
  ['keepwriti.ng', 'keepwriti.ng:443', '', undefined, 'evil.com', 'jane.evil.com', 'jane.keepwriti.ng.evil.com',
    'janekeepwriti.ng', '[::1]', 'jane.keepwriti.ng:abc', 'jane.keepwriti.ng@evil.com'].forEach(function (host) {
    assert.equal(hosts.labelOf(host, ON, ORIGIN), null, String(host));
  });
});

test('security: under the pages domain, anything but one valid label is no writer\'s subdomain', function () {
  ['a.jane.keepwriti.ng', '-jane.keepwriti.ng', 'ja_ne.keepwriti.ng', 'jane..keepwriti.ng', '.keepwriti.ng',
    'x'.repeat(64) + '.keepwriti.ng'].forEach(function (host) {
    var label = hosts.labelOf(host, ON, ORIGIN);
    assert.notEqual(label, null, host);
    assert.equal(hosts.hasSubdomain(label), false, host);
  });
});

test('off, no host is a writer\'s', function () {
  assert.equal(hosts.labelOf('jane.keepwriti.ng', null, ORIGIN), null);
});

test('the origin\'s own host is never a writer\'s, even under the pages domain', function () {
  assert.equal(hosts.labelOf('app.keepwriti.ng', ON, 'https://app.keepwriti.ng'), null);
  assert.equal(hosts.labelOf('jane.keepwriti.ng', ON, 'https://app.keepwriti.ng'), 'jane');
});

test('an @name has a subdomain only if it is a host name Let\'s Encrypt will certify and not reserved', function () {
  ['jane', 'bo', 'jane-doe', 'a1', '0x', 'x'.repeat(30)].forEach(function (name) {
    assert.equal(hosts.hasSubdomain(name), true, name);
  });
  ['www', 'mail', 'api', 'admin', 'autodiscover', 'ns1', 'xn--bcher-kva', 'ab--cd', '-jane', 'jane-', 'ja.ne', 'Jane', '', 'x'.repeat(64), null, 42].forEach(function (name) {
    assert.equal(hosts.hasSubdomain(name), false, String(name));
  });
});

test('every reserved host name is one the pages refuse to give', function () {
  ['www', 'app', 'api', 'admin', 'mail', 'smtp', 'imap', 'ftp', 'help', 'support', 'status', 'blog', 'docs',
    'static', 'assets', 'cdn', 'ns1', 'ns2', 'autoconfig', 'autodiscover'].forEach(function (name) {
    assert.ok(hosts.RESERVED_HOSTS.indexOf(name) !== -1, name);
  });
});

test('a writer\'s site: their subdomain when on, with the origin\'s scheme and port; their path otherwise', function () {
  assert.equal(hosts.siteOf('jane', ON, ORIGIN), 'https://jane.keepwriti.ng');
  assert.equal(hosts.siteOf('jane', { domain: 'localhost' }, 'http://localhost:8080'), 'http://jane.localhost:8080');
  assert.equal(hosts.siteOf('jane', null, ORIGIN), 'https://keepwriti.ng/@jane');
  assert.equal(hosts.siteOf('mail', ON, ORIGIN), 'https://keepwriti.ng/@mail');
});

test('a path on the main host as an address: its writer\'s site, then the rest', function () {
  assert.equal(hosts.addressOf('/@jane/settling-in', ON, ORIGIN), 'https://jane.keepwriti.ng/settling-in');
  assert.equal(hosts.addressOf('/@jane', ON, ORIGIN), 'https://jane.keepwriti.ng/');
  assert.equal(hosts.addressOf('/@jane/feed.xml', ON, ORIGIN), 'https://jane.keepwriti.ng/feed.xml');
  assert.equal(hosts.addressOf('/@mail/x', ON, ORIGIN), 'https://keepwriti.ng/@mail/x');
  assert.equal(hosts.addressOf('/@jane/x', null, ORIGIN), 'https://keepwriti.ng/@jane/x');
});

test('the pages\' own links on a subdomain are its root; on the main host, under /@name', function () {
  assert.equal(hosts.homeOf('jane', ON), '');
  assert.equal(hosts.homeOf('mail', ON), '/@mail');
  assert.equal(hosts.homeOf('jane', null), '/@jane');
});

test('per-host: one router a name, on the entrypoint and resolver set, at the lowest priority', function () {
  var made = hosts.providerConfig(['jane', 'bo'], ON);
  assert.deepEqual(made, {
    http: {
      routers: {
        'write-on-page-bo': { rule: 'Host(`bo.keepwriti.ng`)', entryPoints: ['websecure'], service: 'write_on@docker', priority: 1, tls: { certResolver: 'letsencrypt' } },
        'write-on-page-jane': { rule: 'Host(`jane.keepwriti.ng`)', entryPoints: ['websecure'], service: 'write_on@docker', priority: 1, tls: { certResolver: 'letsencrypt' } }
      }
    }
  });
});

test('per-host with no names in use: no routers, and Traefik is still given valid configuration', function () {
  assert.deepEqual(hosts.providerConfig([], ON), { http: { routers: {} } });
});

test('wildcard: one router for every subdomain, with the wildcard certificate, whatever names are in use', function () {
  var wild = Object.assign({}, ON, { mode: 'wildcard', resolver: 'dns' });
  var made = hosts.providerConfig(['jane'], wild);
  assert.deepEqual(made, {
    http: {
      routers: {
        'write-on-pages': {
          rule: 'HostRegexp(`^[a-z0-9-]+\\.keepwriti\\.ng$`)', entryPoints: ['websecure'], service: 'write_on@docker', priority: 1,
          tls: { certResolver: 'dns', domains: [{ main: '*.keepwriti.ng' }] }
        }
      }
    }
  });
  assert.deepEqual(hosts.providerConfig([], wild), made);
});

test('security: the provider names no host for a name that can\'t have a subdomain', function () {
  var made = hosts.providerConfig(['jane', 'www', 'evil.com', 'a`)||Host(`x', 'xn--abc', 'Jane'], ON);
  assert.deepEqual(Object.keys(made.http.routers), ['write-on-page-jane']);
  assert.ok(JSON.stringify(made).indexOf('evil') === -1);
});
