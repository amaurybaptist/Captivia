/**
 * Compare la base, une fois les migrations appliquées, à prisma/schema.prisma : `npm run db:drift`.
 * Échoue si une modification du schéma n'a pas sa migration, et affiche le SQL qui manque.
 * Lit DATABASE_URL (base de test), n'écrit rien.
 */
import { spawnSync } from 'node:child_process';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL attendu : une base de test où `npx prisma migrate deploy` est passé.');
  process.exit(1);
}
const { status, stdout, stderr } = spawnSync(
  'npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script --exit-code',
  { shell: true, encoding: 'utf8' },
);
if (status === 0) {
  console.log('Schéma et migrations : aucun écart.');
} else if (status === 2) {
  console.error(`prisma/schema.prisma a changé sans migration. Il manque :\n\n${stdout}`);
  console.error('Créer la migration : npx prisma migrate dev --name <ce_qui_change> (docs/AJOUTER.md).');
  process.exit(1);
} else {
  console.error(stderr || stdout);
  process.exit(1);
}
