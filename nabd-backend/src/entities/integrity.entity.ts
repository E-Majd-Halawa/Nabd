import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('integrity_reports')
export class IntegrityReport {
  @PrimaryGeneratedColumn()
  id: number;

  @CreateDateColumn({ name: 'run_at' })
  runAt: Date;

  @Column({ type: 'boolean' })
  ok: boolean;

  @Column({ type: 'jsonb', default: '[]' })
  findings: Array<{ check: string; details: string }>;
}
