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

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
