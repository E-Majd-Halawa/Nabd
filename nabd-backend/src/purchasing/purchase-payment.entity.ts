import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('purchase_payments')
export class PurchasePayment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'purchase_id', type: 'int' })
  purchaseId: number;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount: string;

  @Column({ type: 'varchar', default: 'cash' })
  method: string;

  @Column({ name: 'user_id', type: 'int', nullable: true })
  userId: number | null;

  @Column({ name: 'receipt_no', type: 'int', nullable: true })
  receiptNo: number | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
