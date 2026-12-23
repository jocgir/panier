// Two made-up accounts of one family in the local shared database, each with a session, to try Panier and its sharing.
// Usage: npm run db:local, then npm run dev:account
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const hash = t => createHash('sha256').update(t).digest('hex');
const now = `'${new Date().toISOString()}'`;
const people = [
  ['alex', 'Alex', 1],
  ['sacha', 'Sacha', 0],
];
execFileSync(
  'npx',
  [
    'wrangler',
    'd1',
    'execute',
    'PL',
    '--local',
    '--command',
    `INSERT OR IGNORE INTO groups (id,name,created,created_by) VALUES ('dev-group','Famille Test',${now},'dev-alex');` +
      people
        .map(
          ([id, name, admin]) => `
  INSERT OR IGNORE INTO accounts (id,email,created) VALUES ('dev-${id}','${id}@example.test',${now});
  INSERT OR IGNORE INTO account_emails (email,account_id,confirmed) VALUES ('${id}@example.test','dev-${id}',${now});
  INSERT OR IGNORE INTO members (id,group_id,name,email,is_admin,active,in_memory,created) VALUES ('dev-m-${id}','dev-group','${name}','${id}@example.test',${admin},1,0,${now});
  INSERT OR REPLACE INTO sessions (hash,account_id,created,seen,agent) VALUES ('${hash(`dev-${id}`)}','dev-${id}',${now},${now},NULL);`,
        )
        .join(''),
  ],
  { stdio: 'inherit' },
);
console.log('\nSign in on the page with alex@example.test or sacha@example.test: the code shows there.');
