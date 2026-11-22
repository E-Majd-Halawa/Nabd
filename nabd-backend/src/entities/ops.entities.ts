import { Entity, PrimaryColumn, Column, UpdateDateColumn, PrimaryGeneratedColumn, CreateDateColumn } from 'typeorm';

@Entity('brand_settings')
export class BrandSetting {
  @PrimaryColumn({ type: 'int', default: 1 })
  id: number;

  @Column({ type: 'varchar', length: 120, default: '' })
  name: string;

  @Column({ type: 'text', default: '' })
  logo: string;

  @Column({ type: 'int', default: 8 })
  open: number;

  @Column({ type: 'int', default: 17 })
  close: number;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}

@Entity('app_settings')
export class AppSetting {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  key: string;

  @Column({ type: 'jsonb' })
  value: Record<string, unknown>;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}

@Entity('waitlist')
export class WaitlistEntry {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'patient_id', type: 'int' })
  patientId: number;

  @Column({ name: 'doctor_id', type: 'int', nullable: true })
  doctorId: number | null;

  @Column({ name: 'date_from', type: 'date' })
  dateFrom: string;

  @Column({ name: 'date_to', type: 'date' })
  dateTo: string;

  @Column({ type: 'varchar', nullable: true })
  period: string | null;

  @Column({ type: 'text', default: '' })
  note: string;

  @Column({ type: 'varchar', default: 'waiting' })
  status: string;

  @Column({ name: 'notified_slot', type: 'jsonb', nullable: true })
  notifiedAppointmentSlot: Record<string, unknown> | null;

  @Column({ name: 'created_by', type: 'int' })
  createdBy: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}

@Entity('notifications')
export class Notification {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar' })
  type: string;

  @Column({ name: 'target_role', type: 'varchar' })
  targetRole: string;

  @Column({ type: 'jsonb' })
  payload: Record<string, unknown>;

  @Column({ name: 'is_read', type: 'boolean', default: false })
  isRead: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
