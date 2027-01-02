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

  @Column({ type: 'varchar', length: 64, default: '' })
  phone: string;

  @Column({ type: 'varchar', length: 160, default: '' })
  hours: string;

  @Column({ name: 'hours_en', type: 'varchar', length: 160, default: '' })
  hoursEn: string;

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

  @Column({ name: 'specialty_id', type: 'int', nullable: true })
  specialtyId: number | null;

  @Column({ type: 'varchar', length: 64, default: '' })
  pref: string;

  @Column({ type: 'boolean', default: false })
  urgent: boolean;

  @Column({ name: 'booked_appt_id', type: 'int', nullable: true })
  bookedApptId: number | null;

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

  @Column({ name: 'target_user_id', type: 'int', nullable: true })
  targetUserId: number | null;

  @Column({ name: 'read_by', type: 'jsonb', default: () => "'[]'::jsonb" })
  readBy: number[];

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

  @Column({ type: 'varchar', length: 200, default: '' })
  generic: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  barcode: string | null;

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

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}

@Entity('reviews')
@Index('uq_reviews_identity', ['name', 'rating', 'comment'], { unique: true })
@Index('idx_reviews_status_created', ['status', 'createdAt'])
@Check('chk_reviews_rating', 'rating >= 1 AND rating <= 5')
@Check('chk_reviews_status', "status IN ('pending','confirmed','hidden')")
export class Review {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'smallint' })
  rating: number;

  @Column({ type: 'text' })
  comment: string;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}

@Entity('clinic_settings')
@Check('chk_clinic_hours', 'open_hr >= 0 AND close_hr <= 24 AND open_hr < close_hr')
@Check('chk_clinic_whatsapp', "whatsapp IS NULL OR whatsapp = '' OR whatsapp ~ '^[0-9]+$'")
@Check('chk_clinic_map', '(map_lat IS NULL) = (map_lng IS NULL)')
export class ClinicSetting {
  @PrimaryColumn({ type: 'int', default: 1 })
  id: number;

  @Column({ name: 'contact_phone', type: 'varchar', length: 32, nullable: true })
  contactPhone: string | null;

  @Column({ name: 'contact_email', type: 'varchar', length: 120, nullable: true })
  contactEmail: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  whatsapp: string | null;

  @Column({ name: 'social_facebook', type: 'varchar', length: 300, nullable: true })
  socialFacebook: string | null;

  @Column({ name: 'social_instagram', type: 'varchar', length: 300, nullable: true })
  socialInstagram: string | null;

  @Column({ name: 'social_twitter', type: 'varchar', length: 300, nullable: true })
  socialTwitter: string | null;

  @Column({ name: 'social_tiktok', type: 'varchar', length: 300, nullable: true })
  socialTiktok: string | null;

  @Column({ name: 'social_youtube', type: 'varchar', length: 300, nullable: true })
  socialYoutube: string | null;

  @Column({ name: 'address_ar', type: 'text', default: '' })
  addressAr: string;

  @Column({ name: 'address_en', type: 'text', default: '' })
  addressEn: string;

  @Column({ name: 'map_lat', type: 'numeric', precision: 10, scale: 7, nullable: true })
  mapLat: string | null;

  @Column({ name: 'map_lng', type: 'numeric', precision: 10, scale: 7, nullable: true })
  mapLng: string | null;

  @Column({ name: 'hours_ar', type: 'varchar', length: 64, default: '' })
  hoursAr: string;

  @Column({ name: 'hours_en', type: 'varchar', length: 64, default: '' })
  hoursEn: string;

  @Column({ name: 'emergency_hours_ar', type: 'varchar', length: 64, nullable: true })
  emergencyHoursAr: string | null;

  @Column({ name: 'emergency_hours_en', type: 'varchar', length: 64, nullable: true })
  emergencyHoursEn: string | null;

  @Column({ name: 'open_hr', type: 'smallint', default: 8 })
  openHr: number;

  @Column({ name: 'close_hr', type: 'smallint', default: 17 })
  closeHr: number;

  @Column({ type: 'text', default: '' })
  logo: string;

  @Column({ name: 'hero_image', type: 'text', default: '' })
  heroImage: string;

  @Column({ name: 'about_ar', type: 'text', default: '' })
  aboutAr: string;

  @Column({ name: 'about_en', type: 'text', default: '' })
  aboutEn: string;

  @Column({ name: 'discover_title_ar', type: 'text', default: '' })
  discoverTitleAr: string;

  @Column({ name: 'discover_title_en', type: 'text', default: '' })
  discoverTitleEn: string;

  @Column({ name: 'discover_text_ar', type: 'text', default: '' })
  discoverTextAr: string;

  @Column({ name: 'discover_text_en', type: 'text', default: '' })
  discoverTextEn: string;

  @Column({ name: 'discover_photos', type: 'jsonb', default: () => "'[]'" })
  discoverPhotos: string[];

  @Column({ name: 'tech_title_ar', type: 'text', default: '' })
  techTitleAr: string;

  @Column({ name: 'tech_title_en', type: 'text', default: '' })
  techTitleEn: string;

  @Column({ name: 'tech_text_ar', type: 'text', default: '' })
  techTextAr: string;

  @Column({ name: 'tech_text_en', type: 'text', default: '' })
  techTextEn: string;

  @Column({ name: 'tech_photos', type: 'jsonb', default: () => "'[]'" })
  techPhotos: string[];

  @Column({ name: 'milestones_ar', type: 'jsonb', default: () => "'[]'" })
  milestonesAr: Record<string, unknown>[];

  @Column({ name: 'milestones_en', type: 'jsonb', default: () => "'[]'" })
  milestonesEn: Record<string, unknown>[];

  @Column({ name: 'before_after_ar', type: 'jsonb', default: () => "'[]'" })
  beforeAfterAr: Record<string, unknown>[];

  @Column({ name: 'before_after_en', type: 'jsonb', default: () => "'[]'" })
  beforeAfterEn: Record<string, unknown>[];

  @Column({ name: 'faq_ar', type: 'jsonb', default: () => "'[]'" })
  faqAr: Record<string, unknown>[];

  @Column({ name: 'faq_en', type: 'jsonb', default: () => "'[]'" })
  faqEn: Record<string, unknown>[];

  @Column({ name: 'blog_ar', type: 'jsonb', default: () => "'[]'" })
  blogAr: Record<string, unknown>[];

  @Column({ name: 'blog_en', type: 'jsonb', default: () => "'[]'" })
  blogEn: Record<string, unknown>[];

  @Column({ name: 'journey_ar', type: 'jsonb', default: () => "'[]'" })
  journeyAr: Record<string, unknown>[];

  @Column({ name: 'journey_en', type: 'jsonb', default: () => "'[]'" })
  journeyEn: Record<string, unknown>[];

  @Column({ name: 'ai_enabled', type: 'boolean', default: false })
  aiEnabled: boolean;

  @Column({ name: 'ai_base_url', type: 'varchar', length: 255, nullable: true })
  aiBaseUrl: string | null;

  @Column({ name: 'ai_model', type: 'varchar', length: 120, nullable: true })
  aiModel: string | null;

  @Column({ name: 'ai_api_key_enc', type: 'text', nullable: true })
  aiApiKeyEnc: string | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}

@Entity('certificates')
@Check('chk_certificates_title', 'length(btrim(title)) > 0')
export class Certificate {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 120 })
  title: string;

  @Column({ type: 'varchar', length: 120, default: '' })
  issuer: string;

  @Column({ type: 'text', nullable: true })
  image: string | null;

  @Column({ name: 'is_demo', type: 'boolean', default: true })
  isDemo: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}

@Entity('settings_audit_log')
@Check('chk_settings_audit_action', "action IN ('CREATE','UPDATE','DELETE')")
export class SettingsAuditLog {
  @PrimaryGeneratedColumn('increment', { type: 'bigint' })
  id: string;

  @Column({ type: 'varchar', length: 64 })
  key: string;

  @Column({ name: 'old_value', type: 'jsonb', nullable: true })
  oldValue: Record<string, unknown> | null;

  @Column({ name: 'new_value', type: 'jsonb', nullable: true })
  newValue: Record<string, unknown> | null;

  @Column({ name: 'user_id', type: 'int' })
  userId: number;

  @CreateDateColumn({ name: 'changed_at', type: 'timestamptz' })
  changedAt: Date;

  @Column({ type: 'varchar', length: 10, default: 'UPDATE' })
  action: string;
}
