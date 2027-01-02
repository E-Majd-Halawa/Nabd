import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('supply_movements')
export class SupplyMovement {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'supply_id', type: 'int' })
  supplyId: number;

  @Column({ type: 'varchar' })
  kind: string;

  @Column({ type: 'int' })
  qty: number;

  @Column({ name: 'ref_id', type: 'int', nullable: true })
  refId: number | null;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @Column({ name: 'user_id', type: 'int', nullable: true })
  userId: number | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
