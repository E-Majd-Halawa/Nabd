import { Entity, PrimaryColumn, Column, UpdateDateColumn } from 'typeorm';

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
