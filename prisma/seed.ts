import 'dotenv/config';
import {
  ensureDatabaseConnection,
  pgPool,
  prisma,
  syncSeedDatabaseToPostgres,
} from '../src/server/config/prisma.ts';

async function main() {
  const status = await ensureDatabaseConnection();
  if (status === 'unconfigured' || status === 'error') {
    throw new Error('Configura DATABASE_URL o DIRECT_URL antes de ejecutar el seed en PostgreSQL.');
  }

  console.log('Iniciando seed de FleetCore OS en Supabase PostgreSQL...');
  await syncSeedDatabaseToPostgres();
  console.log('Seed de FleetCore OS completado exitosamente.');
}

main()
  .catch((err) => {
    console.error('Error ejecutando seed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pgPool.end();
  });

