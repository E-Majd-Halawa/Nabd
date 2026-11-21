import 'dotenv/config';
import { DataSource } from 'typeorm';
import { getDataSourceOptions } from '../data-source';
import { User, UserRole } from '../entities/core.entities';
import { Doctor } from '../entities/clinical.entities';
import * as bcrypt from 'bcryptjs';

async function main() {
  const ds = new DataSource(getDataSourceOptions());
  await ds.initialize();
  const repo = ds.getRepository(User);
  const existing = await repo.findOne({ where: { username: 'admin' } });
  if (!existing) {
    const hash = await bcrypt.hash('ChangeMe!123', 12);
    await repo.save(repo.create({ username: 'admin', passwordHash: hash, role: UserRole.ADMIN, tokenVersion: 0, isActive: true }));
    console.log('Seeded admin user');
  }
  // ensure a doctor row exists
  const docRepo = ds.getRepository(Doctor);
  let doctor = await docRepo.findOne({ where: { id: 1 } });
  if (!doctor) {
    doctor = await docRepo.save(docRepo.create({ name: 'Dr. Seed', clinicId: null, specialtyId: null }));
    console.log('Seeded doctor row id=' + doctor.id);
  }
  const existingDoc = await repo.findOne({ where: { username: 'doctor' } });
  if (!existingDoc) {
    const hash = await bcrypt.hash('Demo#12345', 12);
    await repo.save(
      repo.create({ username: 'doctor', passwordHash: hash, role: UserRole.DOCTOR, tokenVersion: 0, isActive: true, doctorId: doctor.id }),
    );
    console.log('Seeded doctor user');
  } else if (!existingDoc.doctorId) {
    existingDoc.doctorId = doctor.id;
    await repo.save(existingDoc);
  }
  const existingReception = await repo.findOne({ where: { username: 'reception' } });
  if (!existingReception) {
    const hash = await bcrypt.hash('Reception#123', 12);
    await repo.save(repo.create({ username: 'reception', passwordHash: hash, role: UserRole.RECEPTION, tokenVersion: 0, isActive: true }));
    console.log('Seeded reception user');
  }

  await ds.destroy();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
