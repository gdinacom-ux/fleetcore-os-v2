import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('🔄 Iniciando sincronización de credenciales para super_admin...');

  // 1. Obtener las credenciales funcionales de gdinacom@gmail.com
  const sourceUser = await prisma.user.findFirst({
    where: {
      email: {
        equals: 'gdinacom@gmail.com',
        mode: 'insensitive',
      },
    },
  });

  if (!sourceUser || !sourceUser.salt || !sourceUser.passwordHash) {
    throw new Error('No se encontró el usuario origen (gdinacom@gmail.com) con salt y passwordHash válidos.');
  }

  console.log(`✅ Credenciales funcionales obtenidas de ${sourceUser.email}`);

  // 2. Upsert del usuario super_admin usando las mismas credenciales
  const superAdmin = await prisma.user.upsert({
    where: {
      email: 'superadmin@titangym.io',
    },
    update: {
      role: 'super_admin',
      active: true,
      salt: sourceUser.salt,
      passwordHash: sourceUser.passwordHash,
      tenantId: null, // o sourceUser.tenantId según la lógica aplicada
    },
    create: {
      id: 'usr-super-admin',
      email: 'superadmin@titangym.io',
      name: 'Super Administrador TITAN',
      role: 'super_admin',
      active: true,
      salt: sourceUser.salt,
      passwordHash: sourceUser.passwordHash,
      tenantId: null,
      createdAt: new Date(),
    },
  });

  console.log(`🚀 Super Admin configurado con éxito:`);
  console.log(`   - ID: ${superAdmin.id}`);
  console.log(`   - Email: ${superAdmin.email}`);
  console.log(`   - Rol: ${superAdmin.role}`);
  console.log(`   - Contraseña activa: Titan2026*`);
}

main()
  .catch((err) => {
    console.error('❌ Error en script de sincronización:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });