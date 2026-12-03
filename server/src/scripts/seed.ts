import bcrypt from 'bcryptjs';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { logger } from '../config/logger';
import { UserModel } from '../models/User';
import { WebsiteModel } from '../models/Website';
import { getOrCreateSettings } from '../services/settingsService';

async function seed() {
  await connectDatabase();

  const adminEmail = 'admin@scrapingstudio.local';
  const existingAdmin = await UserModel.findOne({ email: adminEmail });
  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash('StudioAdmin!2026', 10);
    await UserModel.create({
      email: adminEmail,
      name: 'Studio Architect',
      passwordHash,
      role: 'admin',
    });
    logger.info('Seeded default admin user', { email: adminEmail });
  }

  await getOrCreateSettings();
  logger.info('Seed completed successfully');
  await disconnectDatabase();
}

seed().catch((err) => {
  logger.error('Seed failed', { err });
  process.exit(1);
});
