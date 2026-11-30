import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { Perm } from '../common/decorators';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Controller('admin')
export class PatientDataController {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  @Perm('users')
  @Get('patients/:id/export')
  async exportPatient(@Param('id', ParseIntPipe) id: number) {
    const patientRows = await this.ds.query<Array<Record<string, unknown>>>(`SELECT * FROM patients WHERE id = $1`, [id]);
    const visits = await this.ds.query<Array<Record<string, unknown>>>(`SELECT * FROM visits WHERE patient_id = $1`, [id]);
    const appointments = await this.ds.query<Array<Record<string, unknown>>>(`SELECT * FROM appointments WHERE patient_id = $1`, [id]);
    return { patient: patientRows?.[0] ?? null, visits, appointments };
  }
}
