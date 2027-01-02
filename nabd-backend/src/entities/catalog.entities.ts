import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('clinics')
export class Clinic {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column({ default: true })
  active: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}

@Entity('specialties')
export class Specialty {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}

@Entity('nationalities')
export class Nationality {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}

@Entity('services')
export class Service {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  price: string;

  @Column({ type: 'boolean', default: true })
  active: boolean;

  @Column({ name: 'show_on_site', type: 'boolean', default: false })
  showOnSite: boolean;

  @Column({ name: 'specialty_id', type: 'int', nullable: true })
  specialtyId: number | null;

  @Column({ name: 'name_en', type: 'varchar', length: 200, default: '' })
  nameEn: string;

  @Column({ type: 'varchar', length: 64, default: '' })
  icon: string;

  @Column({ name: 'description', type: 'text', default: '' })
  desc: string;

  @Column({ name: 'desc_en', type: 'text', default: '' })
  descEn: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}

/**
 * Service public-facing fields (intentionally empty – no DB columns added).
 * These are omitted from the public API on purpose; the frontend must hide
 * description/icon when they are empty rather than showing placeholder or broken
 * content. A future decision (قرار مجد) may add columns and panel inputs to
 * fill them from admin settings.
 */
export const SERVICE_PUBLIC_FIELDS_ABSENT = true;
