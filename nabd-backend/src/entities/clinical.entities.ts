import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

@Entity('doctors')
export class Doctor {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column({ name: 'clinic_id', type: 'int', nullable: true })
  clinicId: number | null;

  @Column({ name: 'specialty_id', type: 'int', nullable: true })
  specialtyId: number | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}

@Entity('patients')
@Index('uq_patient_phone', ['phone'], { unique: true, where: 'phone IS NOT NULL' })
export class Patient {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column({ type: 'varchar', nullable: true })
  phone: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}

@Entity('appointments')
@Index('uq_slot', ['doctorId', 'date', 'time'], {
  unique: true,
  where: 'active = true',
})
export class Appointment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'doctor_id', type: 'int' })
  doctorId: number;

  @Column({ name: 'patient_id', type: 'int', nullable: true })
  patientId: number | null;

  @Column({ type: 'date' })
  date: string;

  @Column({ type: 'varchar' })
  time: string;

  @Column({ default: true })
  active: boolean;

  @Column({ type: 'varchar', nullable: true })
  status: string | null;

  @Column({ name: 'version', type: 'int', default: 1 })
  version: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}

@Entity('visits')
@Index('uq_visit_appt', ['apptId'], {
  unique: true,
  where: 'appt_id IS NOT NULL',
})
export class Visit {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'appt_id', type: 'int', nullable: true })
  apptId: number | null;

  @Column({ name: 'patient_id', type: 'int', nullable: true })
  patientId: number | null;

  @Column({ name: 'doctor_id', type: 'int', nullable: true })
  doctorId: number | null;

  @Column({ name: 'version', type: 'int', default: 1 })
  version: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}

@Entity('invoices')
@Index('uq_invoice_visit', ['visitId'], {
  unique: true,
  where: 'visit_id IS NOT NULL',
})
export class Invoice {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'visit_id', type: 'int', nullable: true })
  visitId: number | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  total: string;

  @Column({ name: 'version', type: 'int', default: 1 })
  version: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
