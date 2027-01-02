import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from 'typeorm';

/** Cash refund against an invoice (panel: refunds). amount = cash handed back,
 *  value = worth of returned lines. Immutable once created (finance.js rule). */
@Entity('refunds')
@Index('idx_refunds_invoice_id', ['invoiceId'])
@Index('idx_refunds_close_id', ['closeId'])
export class Refund {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'invoice_id', type: 'int', nullable: true })
  invoiceId: number | null;

  @Column({ name: 'patient_id', type: 'int', nullable: true })
  patientId: number | null;

  @Column({ name: 'user_id', type: 'int', nullable: true })
  userId: number | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  amount: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  value: string;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  lines: Array<Record<string, unknown>>;

  @Column({ type: 'varchar', length: 64, default: 'نقد' })
  method: string;

  @Column({ type: 'varchar', length: 500, default: '' })
  reason: string;

  @Column({ name: 'is_auto', type: 'boolean', default: false })
  isAuto: boolean;

  @Column({ name: 'close_id', type: 'int', nullable: true })
  closeId: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}

@Entity('expenses')
@Index('idx_expenses_close_id', ['closeId'])
export class Expense {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 120 })
  category: string;

  @Column({ name: 'description', type: 'varchar', length: 500 })
  desc: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  amount: string;

  @Column({ type: 'varchar', length: 64, default: 'نقد' })
  method: string;

  @Column({ type: 'varchar', length: 120, default: '' })
  ref: string;

  @Column({ name: 'user_id', type: 'int', nullable: true })
  userId: number | null;

  @Column({ name: 'is_void', type: 'boolean', default: false })
  isVoid: boolean;

  @Column({ name: 'void_reason', type: 'varchar', length: 255, nullable: true })
  voidReason: string | null;

  @Column({ name: 'void_by', type: 'int', nullable: true })
  voidBy: number | null;

  @Column({ name: 'void_at', type: 'timestamptz', nullable: true })
  voidAt: Date | null;

  @Column({ name: 'close_id', type: 'int', nullable: true })
  closeId: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}

/** Cash-drawer close (panel: cashcloses). Totals are recomputed server-side
 *  from the open payments/refunds/expenses at close time; immutable after. */
@Entity('cash_closes')
export class CashClose {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'user_id', type: 'int', nullable: true })
  userId: number | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  opening: string;

  @Column({ name: 'cash_in', type: 'numeric', precision: 12, scale: 2, default: 0 })
  cashIn: string;

  @Column({ name: 'cash_refunds', type: 'numeric', precision: 12, scale: 2, default: 0 })
  cashRefunds: string;

  @Column({ name: 'cash_expenses', type: 'numeric', precision: 12, scale: 2, default: 0 })
  cashExpenses: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  expected: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  counted: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  diff: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  deposit: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  carry: string;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  other: Record<string, unknown>;

  @Column({ name: 'n_in', type: 'int', default: 0 })
  nIn: number;

  @Column({ name: 'n_ref', type: 'int', default: 0 })
  nRef: number;

  @Column({ name: 'n_exp', type: 'int', default: 0 })
  nExp: number;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  collected: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  refunded: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  spent: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  net: string;

  @Column({ name: 'from_date', type: 'date', nullable: true })
  fromDate: string | null;

  @Column({ name: 'to_date', type: 'date', nullable: true })
  toDate: string | null;

  @Column({ type: 'varchar', length: 500, default: '' })
  note: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
