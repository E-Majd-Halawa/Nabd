import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { PatientsService } from '../patients/patients.service';
import { UserRole } from '../entities/core.entities';

@Injectable()
export class TimelineService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly patients: PatientsService,
  ) {}

  async getTimeline(patientId: number, role: UserRole, doctorId: number | null) {
    // Reuse the patient access rule (doctors only see their own patients) so the
    // timeline cannot be used to probe another doctor's patient history.
    await this.patients.get(patientId, role, doctorId);

    // Basic timeline: merge visits, prescriptions, lab requests
    const visits = await this.ds.query<Array<Record<string, unknown>>>(
      `SELECT 'visit' AS type, id, created_at AS at FROM visits WHERE patient_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [patientId],
    );
    return { items: visits, nextCursor: null };
  }
}
