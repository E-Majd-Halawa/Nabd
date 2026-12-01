import 'dotenv/config';
import { DataSource } from 'typeorm';
import { getDataSourceOptions } from '../data-source';
import { User, UserRole } from '../entities/core.entities';
import { Doctor } from '../entities/clinical.entities';
import { Service } from '../entities/catalog.entities';
import { AppSetting } from '../entities/ops.entities';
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

  const roleSeeds: Array<{ username: string; password: string; role: UserRole }> = [
    { username: 'pharmacist', password: 'Pharmacist#123', role: UserRole.PHARMACIST },
    { username: 'lab', password: 'Lab#123', role: UserRole.LAB },
    { username: 'purchasing', password: 'Purchasing#123', role: UserRole.PURCHASING },
  ];
  for (const rs of roleSeeds) {
    const existingRole = await repo.findOne({ where: { username: rs.username } });
    if (!existingRole) {
      const hash = await bcrypt.hash(rs.password, 12);
      await repo.save(repo.create({ username: rs.username, passwordHash: hash, role: rs.role, tokenVersion: 0, isActive: true }));
      console.log('Seeded ' + rs.role + ' user');
    }
  }

  // Examination service + billing setting so a freshly seeded DB can start visits.
  const serviceRepo = ds.getRepository(Service);
  let visitService = await serviceRepo.findOne({ where: { name: 'كشف' } });
  if (!visitService) {
    visitService = await serviceRepo.save(serviceRepo.create({ name: 'كشف', price: '50.00' }));
    console.log('Seeded visit service id=' + visitService.id);
  }
  const settingRepo = ds.getRepository(AppSetting);
  const billing = await settingRepo.findOne({ where: { key: 'billing' } });
  const billingId = Number((billing?.value as { visitServiceId?: unknown } | null | undefined)?.visitServiceId);
  const configured = Number.isInteger(billingId) && billingId > 0 ? await serviceRepo.findOne({ where: { id: billingId } }) : null;
  if (!configured) {
    await settingRepo.save(settingRepo.create({ key: 'billing', value: { visitServiceId: visitService.id } }));
    console.log('Seeded billing setting');
  }

  // pharmacy setting
  const pharmSetting = await settingRepo.findOne({ where: { key: 'pharmacy' } });
  if (!pharmSetting) {
    await settingRepo.save(settingRepo.create({ key: 'pharmacy', value: { expiryWarnDays: 90 } }));
    console.log('Seeded pharmacy setting');
  }

  await ds.destroy();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
