import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

export interface PurchaseLine {
  supplyId: number;
  qty: number;
  cost: string;
}

@Entity('purchases')
export class Purchase {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'supplier_id', type: 'int' })
  supplierId: number;

  @Column({ type: 'date' })
  date: string;

  @Column({ name: 'invoice_no', type: 'varchar', nullable: true })
  invoiceNo: string | null;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @Column({ type: 'jsonb', default: '[]' })
  lines: PurchaseLine[];

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  total: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  paid: string;

  @Column({ type: 'varchar', default: 'draft' })
  status: string;

  @Column({ name: 'received_at', type: 'timestamp', nullable: true })
  receivedAt: Date | null;

  @Column({ name: 'received_by', type: 'int', nullable: true })
  receivedBy: number | null;

  @Column({ name: 'version', type: 'int', default: 1 })
  version: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
