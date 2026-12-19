import { MigrationInterface, QueryRunner, Table } from 'typeorm';

export class Init1645792000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // --- reviews table ---
    await queryRunner.createTable(
      new Table({
        name: 'reviews',
        columns: [
          { name: 'id', type: 'int', isPrimary: true, isGenerated: true },
          { name: 'name', type: 'varchar', length: '100' },
          { name: 'rating', type: 'smallint' },
          { name: 'comment', type: 'text' },
          { name: 'status', type: 'varchar', length: '20', default: "'pending'" },
          { name: 'created_at', type: 'timestamptz' },
          { name: 'updated_at', type: 'timestamptz' },
        ],
        indices: [
          { columnNames: ['name', 'rating', 'comment'], isUnique: true },
        ],
      }),
      true,
    );

    // Add check constraint for rating
    await queryRunner.query(
      `ALTER TABLE reviews ADD CONSTRAINT chk_reviews_rating CHECK (rating > 0 AND rating < 6)`,
    );

    // --- clinic_settings table ---
    await queryRunner.createTable(
      new Table({
        name: 'clinic_settings',
        columns: [
          { name: 'id', type: 'int', isPrimary: true, isGenerated: true },
          { name: 'contact_phone', type: 'varchar', length: '32', isNullable: true },
          { name: 'contact_email', type: 'varchar', length: '120', isNullable: true },
          { name: 'whatsapp', type: 'varchar', length: '32', isNullable: true },
          { name: 'address_ar', type: 'text', isNullable: true },
          { name: 'address_en', type: 'text', isNullable: true },
          { name: 'map_lat', type: 'numeric', precision: 10, scale: 7, isNullable: true },
          { name: 'map_lng', type: 'numeric', precision: 10, scale: 7, isNullable: true },
          { name: 'hours_ar', type: 'varchar', length: '64' },
          { name: 'hours_en', type: 'varchar', length: '64' },
          { name: 'emergency_hours_ar', type: 'varchar', length: '64', isNullable: true },
          { name: 'emergency_hours_en', type: 'varchar', length: '64', isNullable: true },
          { name: 'open_hr', type: 'int', default: 8 },
          { name: 'close_hr', type: 'int', default: 17 },
          { name: 'logo', type: 'text', isNullable: true },
          { name: 'created_at', type: 'timestamptz' },
          { name: 'updated_at', type: 'timestamptz' },
        ],
        indices: [
          { column: ['whatsapp'], where: `whatsapp IS NOT NULL AND whatsapp != ''` },
        ],
      }),
      true,
    );

    // Add check constraint for whatsapp
    await queryRunner.query(
      `ALTER TABLE clinic_settings ADD CONSTRAINT chk_clinic_whatsapp CHECK (whatsapp IS NULL OR whatsapp ~ '^[0-9]+$')`,
    );

    // Add check constraint for hours
    await queryRunner.query(
      `ALTER TABLE clinic_settings ADD CONSTRAINT chk_clinic_hours CHECK (open_hr < close_hr)`,
    );

    // --- certificates table ---
    await queryRunner.createTable(
      new Table({
        name: 'certificates',
        columns: [
          { name: 'id', type: 'int', isPrimary: true, isGenerated: true },
          { name: 'title', type: 'varchar', length: '120' },
          { name: 'issuer', type: 'varchar', length: '120' },
          { name: 'image', type: 'text', isNullable: true },
          { name: 'is_demo', type: 'boolean', default: true },
          { name: 'created_at', type: 'timestamptz' },
          { name: 'updated_at', type: 'timestamptz' },
        ],
        indices: [
          { column: ['is_demo'] },
        ],
      }),
      true,
    );

    // --- settings_audit_log table ---
    await queryRunner.createTable(
      new Table({
        name: 'settings_audit_log',
        columns: [
          { name: 'id', type: 'bigint', isPrimary: true, isGenerated: true },
          { name: 'key', type: 'varchar', length: '64' },
          { name: 'old_value', type: 'jsonb' },
          { name: 'new_value', type: 'jsonb' },
          { name: 'user_id', type: 'int' },
          { name: 'changed_at', type: 'timestamptz' },
          { name: 'action', type: 'varchar', length: '10' },
        ],
      }),
      true,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('settings_audit_log');
    await queryRunner.dropTable('certificates');
    await queryRunner.dropTable('clinic_settings');
    await queryRunner.dropTable('reviews');
  }
}