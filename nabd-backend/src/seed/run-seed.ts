import 'dotenv/config';
import { DataSource } from 'typeorm';
import { getDataSourceOptions } from '../data-source';
import { User, UserRole } from '../entities/core.entities';
import { Doctor } from '../entities/clinical.entities';
import { Clinic, Specialty, Service } from '../entities/catalog.entities';
import { AppSetting } from '../entities/ops.entities';
import * as bcrypt from 'bcryptjs';

async function main() {
  const ds = new DataSource(getDataSourceOptions());
  await ds.initialize();
  try {
    const repo = ds.getRepository(User);
    const existing = await repo.findOne({ where: { username: 'admin' } });
    if (!existing) {
      const hash = await bcrypt.hash('ChangeMe!123', 12);
      await repo.save(repo.create({ username: 'admin', passwordHash: hash, role: UserRole.ADMIN, tokenVersion: 0, isActive: true }));
      console.log('Seeded admin user');
    }

    // ------------------------------------------------------------------ demo catalog (opt-in, non-production only)
    // Accounts are seeded by default. Demo clinics/specialties/doctors/services are
    // created only with explicit SEED_DEMO_CATALOG=true outside production.
    const seedDemoCatalog = process.env.SEED_DEMO_CATALOG === 'true' && process.env.NODE_ENV !== 'production';
    if (process.env.SEED_DEMO_CATALOG === 'true' && process.env.NODE_ENV === 'production') {
      console.warn('SEED_DEMO_CATALOG ignored in production; seeding accounts only.');
    }

    const clinicRepo = ds.getRepository(Clinic);
    const specialtyRepo = ds.getRepository(Specialty);
    const docRepo = ds.getRepository(Doctor);
    let doctor: Doctor | null = null;

    if (seedDemoCatalog) {
      // The legacy ClinicWeb admin shipped with these demo clinics/doctors. Seed them
      // only for test/demo environments, never in production or by default.
      const ensureClinic = async (name: string): Promise<Clinic> => {
        const row = await clinicRepo.findOne({ where: { name } });
        // Never override an explicit deactivation on an existing row.
        return row ?? clinicRepo.save(clinicRepo.create({ name, active: true }));
      };
      const ensureSpecialty = async (name: string): Promise<Specialty> => {
        const row = await specialtyRepo.findOne({ where: { name } });
        return row ?? specialtyRepo.save(specialtyRepo.create({ name }));
      };
      const ensureDoctor = async (name: string, clinicId: number, specialtyId: number): Promise<Doctor> => {
        const row = await docRepo.findOne({ where: { name } });
        if (!row) return docRepo.save(docRepo.create({ name, clinicId, specialtyId, active: true }));
        // Only fill missing links; never override an explicit assignment or deactivation.
        let changed = false;
        if (row.clinicId === null) {
          row.clinicId = clinicId;
          changed = true;
        }
        if (row.specialtyId === null) {
          row.specialtyId = specialtyId;
          changed = true;
        }
        if (changed) await docRepo.save(row);
        return row;
      };

      const internalClinic = await ensureClinic('عيادة الباطنية');
      const dentalClinic = await ensureClinic('عيادة الأسنان');
      const pediatricsClinic = await ensureClinic('عيادة الأطفال');
      const internalSpec = await ensureSpecialty('باطنية');
      const dentalSpec = await ensureSpecialty('أسنان');
      const pediatricsSpec = await ensureSpecialty('أطفال');

      // Adopt the old placeholder row as the first real doctor so the seeded
      // `doctor` user keeps its id. If a real row already exists, hide the
      // placeholder instead of leaving a fourth, mismatched doctor on the site.
      const placeholder = await docRepo.findOne({ where: { name: 'Dr. Seed' } });
      const realDoctor = await docRepo.findOne({ where: { name: 'د. أحمد محمود' } });
      if (realDoctor) {
        doctor = realDoctor;
        if (placeholder && placeholder.id !== realDoctor.id && placeholder.active) {
          placeholder.active = false;
          await docRepo.save(placeholder);
        }
      } else if (placeholder) {
        placeholder.name = 'د. أحمد محمود';
        placeholder.clinicId = internalClinic.id;
        placeholder.specialtyId = internalSpec.id;
        placeholder.active = true;
        doctor = await docRepo.save(placeholder);
        console.log('Adopted placeholder doctor as د. أحمد محمود id=' + doctor.id);
      } else {
        doctor = await ensureDoctor('د. أحمد محمود', internalClinic.id, internalSpec.id);
      }
      // A pre-existing real row may still carry null links; fill only the gaps.
      if (doctor.clinicId === null || doctor.specialtyId === null) {
        doctor.clinicId = doctor.clinicId ?? internalClinic.id;
        doctor.specialtyId = doctor.specialtyId ?? internalSpec.id;
        doctor = await docRepo.save(doctor);
      }
      await ensureDoctor('د. سارة خليل', dentalClinic.id, dentalSpec.id);
      await ensureDoctor('د. خالد يوسف', pediatricsClinic.id, pediatricsSpec.id);
    } else {
      console.log('Demo catalog seed disabled (accounts only; set SEED_DEMO_CATALOG=true in non-production to seed demo catalog).');
    }

    // ------------------------------------------------------------------ users
    const existingDoc = await repo.findOne({ where: { username: 'doctor' } });
    if (!existingDoc) {
      const hash = await bcrypt.hash('Demo#12345', 12);
      await repo.save(
        repo.create({
          username: 'doctor',
          passwordHash: hash,
          role: UserRole.DOCTOR,
          tokenVersion: 0,
          isActive: true,
          doctorId: doctor ? doctor.id : null,
        }),
      );
      console.log('Seeded doctor user');
    } else if (doctor) {
      const linked = existingDoc.doctorId ? await docRepo.findOne({ where: { id: existingDoc.doctorId } }) : null;
      if (!existingDoc.doctorId || (linked && !linked.active)) {
        existingDoc.doctorId = doctor.id;
        await repo.save(existingDoc);
      }
    }
    const existingReception = await repo.findOne({ where: { username: 'reception' } });
    if (!existingReception) {
      const hash = await bcrypt.hash('Reception#123', 12);
      await repo.save(
        repo.create({ username: 'reception', passwordHash: hash, role: UserRole.RECEPTION, tokenVersion: 0, isActive: true }),
      );
      console.log('Seeded reception user');
    }

    // Seed additional doctor accounts mapped to their doctor records.
    // Only in non-production environments to avoid creating accounts in prod.
    // If DOCTOR_PASSWORD is not set, skip these accounts with a warning.
    // Before creating each account, verify the doctor record exists and is not
    // already linked to another user; otherwise skip it with a warning.
    if (process.env.NODE_ENV !== 'production') {
      if (!process.env.DOCTOR_PASSWORD) {
        console.warn('DOCTOR_PASSWORD not set; skipping doctor account seed.');
      } else {
        const doctorUsers: Array<{ username: string; doctorId: number }> = [
          { username: 'doctor2', doctorId: 2 },
          { username: 'doctor3', doctorId: 3 },
          { username: 'doctor5', doctorId: 5 },
          { username: 'doctor6', doctorId: 6 },
        ];
        for (const du of doctorUsers) {
          // Verify doctor record exists
          const docRepo = ds.getRepository(Doctor);
          const doctorRecord = await docRepo.findOne({ where: { id: du.doctorId } });
          if (!doctorRecord) {
            console.warn('Doctor record id=' + du.doctorId + ' not found; skipping account ' + du.username);
            continue;
          }
          // Verify doctor record is not already linked to another user
          const existing = await repo.findOne({ where: { doctorId: du.doctorId } });
          if (existing && existing.id !== 2) {
            // existing 'doctor' user has id=2
            console.warn('Doctor id=' + du.doctorId + ' already linked to user ' + existing.username + '; skipping account ' + du.username);
            continue;
          }
          const existingUsername = await repo.findOne({ where: { username: du.username } });
          if (existingUsername) {
            console.warn('Account ' + du.username + ' already exists; skipping.');
            continue;
          }
          const hash = await bcrypt.hash(process.env.DOCTOR_PASSWORD, 12);
          await repo.save(
            repo.create({
              username: du.username,
              passwordHash: hash,
              role: UserRole.DOCTOR,
              tokenVersion: 0,
              isActive: true,
              doctorId: du.doctorId,
            }),
          );
          console.log('Seeded doctor user: ' + du.username);
        }
      }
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

    const settingRepo = ds.getRepository(AppSetting);

    // Demo services + billing setting are opt-in with the demo catalog. With the default
    // accounts-only seed the admin creates real services and sets the visit service later.
    if (seedDemoCatalog) {
      const serviceRepo = ds.getRepository(Service);
      const ensureService = async (name: string, price: string): Promise<Service> => {
        const row = await serviceRepo.findOne({ where: { name } });
        return row ?? serviceRepo.save(serviceRepo.create({ name, price }));
      };
      const visitService = await ensureService('كشف', '50.00');
      await ensureService('تحليل دم', '30.00');
      await ensureService('أشعة', '80.00');
      await ensureService('تنظيف أسنان', '100.00');

      const billing = await settingRepo.findOne({ where: { key: 'billing' } });
      const billingId = Number((billing?.value as { visitServiceId?: unknown } | null | undefined)?.visitServiceId);
      const configured = Number.isInteger(billingId) && billingId > 0 ? await serviceRepo.findOne({ where: { id: billingId } }) : null;
      if (!configured) {
        await settingRepo.save(settingRepo.create({ key: 'billing', value: { visitServiceId: visitService.id } }));
        console.log('Seeded billing setting');
      }
    }

    // pharmacy setting
    const pharmSetting = await settingRepo.findOne({ where: { key: 'pharmacy' } });
    if (!pharmSetting) {
      await settingRepo.save(settingRepo.create({ key: 'pharmacy', value: { expiryWarnDays: 90 } }));
      console.log('Seeded pharmacy setting');
    }
  } finally {
    await ds.destroy();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
