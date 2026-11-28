import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

@Entity('drug_interactions')
@Index('uq_drug_interaction_pair', ['keyA', 'keyB'], { unique: true })
export class DrugInteraction {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'key_a', type: 'varchar' })
  keyA: string;

  @Column({ name: 'key_b', type: 'varchar' })
  keyB: string;

  @Column({ type: 'varchar' })
  severity: 'warn' | 'severe';

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
