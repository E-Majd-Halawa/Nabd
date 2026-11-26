import { Entity, PrimaryColumn, Column, UpdateDateColumn, PrimaryGeneratedColumn, CreateDateColumn, Index, Check } from 'typeorm';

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

@Entity('medicines')
@Index('uq_medicine_identity', ['identityKey'], { unique: true, where: 'active = true' })
@Check('chk_medicines_stock', 'stock >= 0')
export class Medicine {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column({ type: 'varchar', nullable: true })
  strength: string | null;

  @Column({ type: 'varchar', nullable: true })
  form: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  price: string;

  @Column({ name: 'min_stock', type: 'int', default: 0 })
  minStock: number;

  @Column({ name: 'allergy_keys', type: 'text', default: '' })
  allergyKeys: string;

  @Column({ default: true })
  active: boolean;

  @Column({ type: 'int', default: 0 })
  stock: number;

  @Column({ name: 'identity_key', type: 'varchar' })
  identityKey: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
@Entity('med_batches')
@Check('chk_med_batches_qty', 'qty >= 0')
@Index('uq_med_batch_lot', ['medicineId', 'lot', 'expiry'], { unique: true })
export class MedBatch {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'medicine_id', type: 'int' })
  medicineId: number;

  @Column({ type: 'varchar', length: 60 })
  lot: string;

  @Column({ type: 'date' })
  expiry: string;

  @Column({ type: 'int', default: 0 })
  qty: number;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}

@Entity('idempotency_keys')
@Index('uq_idempotency_key_endpoint_user', ['key', 'endpoint', 'userId'], { unique: true })
export class IdempotencyKey {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 80 })
  key: string;

  @Column({ type: 'varchar', length: 120 })
  endpoint: string;

  @Column({ name: 'user_id', type: 'int' })
  userId: number;

  @Column({ name: 'request_hash', type: 'char', length: 64 })
  requestHash: string;

  @Column({ name: 'response_status', type: 'int', nullable: true })
  responseStatus: number | null;

  @Column({ name: 'response_body', type: 'jsonb', nullable: true })
  responseBody: Record<string, unknown> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;
}

@Entity('stock_movements')
export class StockMovement {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'medicine_id', type: 'int' })
  medicineId: number;

  @Column({ name: 'batch_id', type: 'int', nullable: true })
  batchId: number | null;

  @Column({ type: 'varchar', length: 32 })
  kind: string;

  @Column({ type: 'int' })
  qty: number;

  @Column({ name: 'ref_id', type: 'int', nullable: true })
  refId: number | null;

  @Column({ name: 'user_id', type: 'int', nullable: true })
  userId: number | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
