import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';
import { RxItem } from '../../entities/clinical.entities';

/**
 * Prescription header (step 21). The lines live in the JSONB `items` column as a snapshot of
 * the medicines at order time (frontend: visit.js `sendRx` -> DB.insert('rx', {items})).
 */
@Entity('prescriptions')
@Index('idx_prescriptions_status_id', ['status', 'id'])
@Index('idx_prescriptions_visit', ['visitId'])
@Index('idx_prescriptions_created_id', ['createdAt', 'id'])
export class Prescription {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'visit_id', type: 'int' })
  visitId: number;

  @Column({ name: 'patient_id', type: 'int' })
  patientId: number;

  @Column({ name: 'doctor_id', type: 'int' })
  doctorId: number;

  @Column({ type: 'date' })
  date: string;

  @Column({ type: 'varchar' })
  status: string;

  @Column({ type: 'jsonb' })
  items: RxItem[];

  @Column({ name: 'dispensed_by', type: 'int', nullable: true })
  dispensedBy: number | null;

  @Column({ name: 'dispensed_at', type: 'timestamptz', nullable: true })
  dispensedAt: Date | null;

  @Column({ name: 'pay_notified', type: 'boolean', default: false })
  payNotified: boolean;

  @Column({ type: 'int', default: 1 })
  version: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
