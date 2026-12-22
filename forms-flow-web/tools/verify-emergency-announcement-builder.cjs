// Check the offline builder's shared source and restrictive CSP without executing it.
// Run from any directory: node forms-flow-web/tools/verify-emergency-announcement-builder.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/^\uFEFF/, '').replaceAll('\r\n', '\n');
const announcements = '../src/components/FOI/Announcements/';

function between(text, start, end) {
  const first = text.split(start);
  assert.equal(first.length, 2, `Expected one start marker: ${start}`);
  const last = first[1].split(end);
  assert.equal(last.length, 2, `Expected one end marker after ${start}: ${end}`);
  return last[0];
}

// Only these reviewed import declarations may be removed. Any new dependency
// must be reviewed before the standalone copy can be regenerated.
function stripImport(source, declaration) {
  assert(source.startsWith(declaration + '\n'), 'Shared source imports changed; review builder compatibility.');
  return source.slice(declaration.length + 1);
}
const utilities = read(announcements + 'announcementUtils.js');
const links = read(announcements + 'announcementLink.js');
let emergency = stripImport(read(announcements + 'emergencyAnnouncementFeed.js'), 'import { parseAnnouncementLink } from "./announcementLink";');
emergency = stripImport(emergency, 'import {\n  isValidAnnouncement,\n  selectActiveAnnouncements,\n} from "./announcementUtils";');
const admin = read('../src/components/FOI/Admin/Announcements/announcementAdminUtils.js');
const pacific = 'export const PACIFIC_ZONE' + between(admin, 'export const PACIFIC_ZONE', 'export const isAnnouncementAdmin') +
  'export const formatPacificInput' + between(admin, 'export const formatPacificInput', 'export const lifecycle');
const expected = [utilities, links, emergency, pacific].join('\n').replaceAll('export const ', 'const ');
const normalize = source => source.split('\n').map(line => line.trimEnd()).filter(line => line.trim()).join('\n');
const html = read('emergency-announcement-editor.html');
const actual = between(html, '/* BEGIN SHARED ANNOUNCEMENT VALIDATION */', '/* END SHARED ANNOUNCEMENT VALIDATION */');
assert.equal(normalize(actual), normalize(expected), 'Offline builder validator differs from application source; regenerate and review.');
console.log('PASS: Offline builder matches current application validators and Pacific time conversion.');

function hashContent(tag) {
  return 'sha256-' + createHash('sha256').update(between(html, `<${tag}>`, `</${tag}>`), 'utf8').digest('base64');
}
const policy = `default-src 'none'; script-src '${hashContent('script')}'; style-src '${hashContent('style')}'; connect-src 'none'; base-uri 'none'; form-action 'none'`;
assert(html.includes(`<meta http-equiv="Content-Security-Policy" content="${policy}">`), 'Offline builder CSP hashes or policy do not match its embedded content.');
assert(!html.includes("'unsafe-inline'") && !html.includes("'unsafe-eval'"), 'Broad script/style execution permissions are not allowed.');
assert(!/\sstyle\s*=/i.test(html), 'Inline style attributes are not compatible with the hash-only policy.');
console.log('PASS: Restrictive script/style CSP hashes match; no dynamic source execution.');
