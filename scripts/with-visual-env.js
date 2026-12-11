'use strict';

var fs = require('fs');
var path = require('path');
var os = require('os');
var cp = require('child_process');

var PREFIX = path.join(os.homedir(), '.local', 'opt', 'browser-deps');

function buildVisualEnv(baseEnv) {
  var env = Object.assign({}, baseEnv || process.env);

  var libDirs = [
    path.join(PREFIX, 'usr', 'lib', 'x86_64-linux-gnu'),
    path.join(PREFIX, 'lib', 'x86_64-linux-gnu'),
    path.join(PREFIX, 'usr', 'lib', 'x86_64-linux-gnu', 'mesa'),
    path.join(PREFIX, 'usr', 'lib', 'x86_64-linux-gnu', 'nss'),
    path.join(PREFIX, 'usr', 'lib'),
    path.join(PREFIX, 'lib')
  ].filter(function (d) { return fs.existsSync(d); });

  if (env.LD_LIBRARY_PATH) {
    libDirs.push(env.LD_LIBRARY_PATH);
  }
  env.LD_LIBRARY_PATH = libDirs.join(':');

  var binDirs = [
    path.join(PREFIX, 'usr', 'bin'),
    path.join(PREFIX, 'bin')
  ].filter(function (d) { return fs.existsSync(d); });

  if (env.PATH) {
    binDirs.push(env.PATH);
  }
  env.PATH = binDirs.join(':');

  if (!fs.existsSync('/etc/fonts/fonts.conf') && fs.existsSync(path.join(PREFIX, 'etc', 'fonts', 'fonts.conf'))) {
    env.FONTCONFIG_PATH = path.join(PREFIX, 'etc', 'fonts');
  } else if (!env.FONTCONFIG_PATH && fs.existsSync('/etc/fonts')) {
    env.FONTCONFIG_PATH = '/etc/fonts';
  }

  var dataDirs = [
    path.join(PREFIX, 'usr', 'share'),
    env.XDG_DATA_DIRS || '/usr/local/share:/usr/share'
  ].filter(Boolean);
  env.XDG_DATA_DIRS = dataDirs.join(':');

  var gdkLoaders = path.join(PREFIX, 'usr', 'lib', 'x86_64-linux-gnu', 'gdk-pixbuf-2.0', '2.10.0', 'loaders.cache');
  if (fs.existsSync(gdkLoaders) && !env.GDK_PIXBUF_MODULE_FILE) {
    env.GDK_PIXBUF_MODULE_FILE = gdkLoaders;
  }

  var schemaDir = path.join(PREFIX, 'usr', 'share', 'glib-2.0', 'schemas');
  if (fs.existsSync(path.join(schemaDir, 'gschemas.compiled')) && !env.GSETTINGS_SCHEMA_DIR) {
    env.GSETTINGS_SCHEMA_DIR = schemaDir;
  }

  env.WRITE_ON_BROWSER_DEPS = PREFIX;
  return env;
}

if (require.main === module) {
  var cmd = process.argv[2];
  var args = process.argv.slice(3);
  if (!cmd) {
    console.error('Usage: node scripts/with-visual-env.js <command> [...args]');
    process.exit(1);
  }
  var res = cp.spawnSync(cmd, args, {
    stdio: 'inherit',
    env: buildVisualEnv(process.env)
  });
  if (res.error) {
    console.error(res.error);
    process.exit(1);
  }
  process.exit(typeof res.status === 'number' ? res.status : 0);
}

module.exports = {
  PREFIX: PREFIX,
  buildVisualEnv: buildVisualEnv
};
