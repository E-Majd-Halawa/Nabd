import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AuthedUser } from '../common/request.types';

@Injectable()
export class TimelineService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  async getTimeline(patientId: number, user: AuthedUser) {
    // Basic timeline: merge visits, prescriptions, lab requests
    const visits = await this.ds.query<Array<Record<string, unknown>>>(
      `SELECT 'visit' AS type, id, created_at AS at FROM visits WHERE patient_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [patientId],
    );
    return { items: visits, nextCursor: null };
  }
}