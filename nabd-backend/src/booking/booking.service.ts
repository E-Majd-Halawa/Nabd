import { Injectable, HttpException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource, FindOptionsWhere } from 'typeorm';
import { Doctor } from '../entities/clinical.entities';
import { Patient } from '../entities/clinical.entities';
import { Appointment } from '../entities/clinical.entities';
import { isUniqueViolation } from '../common/db-errors';
import { norm, normPhone } from '../common/text';

export interface BookingInput {
  name: string;
  phone: string;
  doctorId: number;
  date: string;
  time: string;
}

@Injectable()
export class BookingService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(Doctor) private readonly doctors: Repository<Doctor>,
    @InjectRepository(Patient) private readonly patients: Repository<Patient>,
    @InjectRepository(Appointment) private readonly appts: Repository<Appointment>,
  ) {}

  async listDoctors() {
    return this.doctors.find({ take: 100 });
  }

  async book(dto: BookingInput) {
    if (!dto.name || dto.name.trim().length < 2) throw new HttpException({ ok: false, error: 'name' }, 422);
    if (!dto.phone || dto.phone.trim().length < 7) throw new HttpException({ ok: false, error: 'phone' }, 422);

    try {
      return await this.ds.transaction(async (m) => {
        const doctorRepo = m.getRepository(Doctor);
        const patientRepo = m.getRepository(Patient);
        const apptRepo = m.getRepository(Appointment);

        const doctor = await doctorRepo.findOne({ where: { id: dto.doctorId } });
        if (!doctor) throw new HttpException({ ok: false, error: 'nodoctor' }, 409);

        const nameNorm = norm(dto.name);
        const mobileNorm = normPhone(dto.phone) || null;
        let patient = await patientRepo.findOne({ where: { nameNorm, mobileNorm } as FindOptionsWhere<Patient> });
        if (patient) {
          const count = await apptRepo.count({ where: { patientId: patient.id, active: true } });
          if (count >= 3) throw new HttpException({ ok: false, error: 'limit' }, 409);
        } else {
          patient = patientRepo.create({ name: dto.name, phone: dto.phone, nameNorm, mobileNorm });
          patient = await patientRepo.save(patient);
        }

        // slot check relies on uq_slot; attempt insert and catch 23505
        const appt = apptRepo.create({
          doctorId: dto.doctorId,
          patientId: patient.id,
          date: dto.date,
          time: dto.time,
          status: 'محجوز',
          active: true,
          version: 1,
          source: 'online',
        });
        const saved = await apptRepo.save(appt);
        saved.bookingRef = String(saved.id).toUpperCase();
        await apptRepo.save(saved);
        // ensure patient regStatus reflects data
        return { ok: true, ref: saved.id, doctor: doctor.name, date: dto.date, time: dto.time };
      });
    } catch (e: unknown) {
      if (e instanceof HttpException) throw e;
      if (isUniqueViolation(e)) throw new HttpException({ ok: false, error: 'noslot' }, 409);
      throw e;
    }
  }
}
