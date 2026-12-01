'use strict';

const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync('admin/admin.html', 'utf8');
const scripts = [...html.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script>/gi)]
  .filter(match => !/\\bsrc\\s*=/.test(match[1]) && !/\\btype\\s*=\\s*["']application\\//i.test(match[1]))
  .map(match => match[2])
  .filter(source => source.trim());

if (!scripts.length) throw new Error('No inline admin scripts were found.');
scripts.forEach((source, index) => {
  new vm.Script(source, { filename: 'admin-inline-' + (index + 1) + '.js' });
});
process.stdout.write('Parsed ' + scripts.length + ' inline admin script(s).\\n');
