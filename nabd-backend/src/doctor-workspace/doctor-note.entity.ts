import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('doctor_notes')
export class DoctorNote {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'doctor_id', type: 'int' })
  doctorId: number;

  @Column({ name: 'patient_id', type: 'int', nullable: true })
  patientId: number | null;

  @Column({ type: 'text' })
  text: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
