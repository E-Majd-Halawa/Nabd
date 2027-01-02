import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * D2/D3 panel linking: finance ledger tables (refunds/expenses/cash_closes),
 * panel fields on invoices/payments/medicines/suppliers/supplies/services,
 * movement reasons, per-doctor schedule, notification target user.
 * Additive only; demo accounts and seeded catalog rows are untouched.
 */
export class PanelLinkComplete1799000000000 implements MigrationInterface {
  name = 'PanelLinkComplete1799000000000';

  public async up(q: QueryRunner): Promise<void> {
    const add = async (table: string, col: string, def: string) => {
      await q.query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "${col}" ${def}`);
    };
    // invoices panel fields
    await add('invoices', 'doctor_id', 'int NULL');
    await add('invoices', 'clinic_id', 'int NULL');
    await add('invoices', 'appt_id', 'int NULL');
    await add('invoices', 'is_pre', 'boolean NOT NULL DEFAULT false');
    await add('invoices', 'is_auto', 'boolean NOT NULL DEFAULT false');
    await add('invoices', 'type', `varchar(32) NOT NULL DEFAULT 'نقد'`);
    await add('invoices', 'pay_ask', 'jsonb NULL');
    await add('invoices', 'returns', `jsonb NOT NULL DEFAULT '[]'::jsonb`);
    await add('invoices', 'user_id', 'int NULL');
    // payments void/close/auto
    await add('payments', 'is_void', 'boolean NOT NULL DEFAULT false');
    await add('payments', 'void_reason', 'varchar(255) NULL');
    await add('payments', 'void_by', 'int NULL');
    await add('payments', 'void_at', 'timestamptz NULL');
    await add('payments', 'close_id', 'int NULL');
    await add('payments', 'is_auto', 'boolean NOT NULL DEFAULT false');
    // medicines panel fields
    await add('medicines', 'generic', `varchar(200) NOT NULL DEFAULT ''`);
    await add('medicines', 'barcode', 'varchar(64) NULL');
    await q.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_medicines_barcode" ON "medicines" ("barcode") WHERE "barcode" IS NOT NULL AND "barcode" <> ''`,
    );
    await add('stock_movements', 'reason', 'text NULL');
    // suppliers / supplies panel fields
    await add('suppliers', 'phone', `varchar(64) NOT NULL DEFAULT ''`);
    await add('suppliers', 'address', `varchar(300) NOT NULL DEFAULT ''`);
    await add('suppliers', 'note', `text NOT NULL DEFAULT ''`);
    await add('supplies', 'category', `varchar(120) NOT NULL DEFAULT ''`);
    await add('supplies', 'unit', `varchar(64) NOT NULL DEFAULT ''`);
    await add('supplies', 'supplier_id', 'int NULL');
    await add('supply_movements', 'reason', 'text NULL');
    await add('supply_movements', 'user_id', 'int NULL');
    // services / doctors / notifications
    await add('services', 'active', 'boolean NOT NULL DEFAULT true');
    await add('doctors', 'schedule', 'jsonb NULL');
    await add('notifications', 'target_user_id', 'int NULL');
    await add('notifications', 'read_by', `jsonb NOT NULL DEFAULT '[]'::jsonb`);
    await add('services', 'show_on_site', 'boolean NOT NULL DEFAULT false');
    await add('services', 'specialty_id', 'int NULL');
    await add('services', 'name_en', `varchar(200) NOT NULL DEFAULT ''`);
    await add('services', 'icon', `varchar(64) NOT NULL DEFAULT ''`);
    await add('services', 'description', `text NOT NULL DEFAULT ''`);
    await add('services', 'desc_en', `text NOT NULL DEFAULT ''`);
    await add('waitlist', 'specialty_id', 'int NULL');
    await add('waitlist', 'pref', `varchar(64) NOT NULL DEFAULT ''`);
    await add('waitlist', 'urgent', 'boolean NOT NULL DEFAULT false');
    await add('waitlist', 'booked_appt_id', 'int NULL');
    await add('lab_requests', 'seen', 'boolean NOT NULL DEFAULT false');
    await add('lab_requests', 'received_at', 'timestamptz NULL');
    await add('lab_requests', 'pay_warn', 'varchar(32) NULL');
    await add('prescriptions', 'pay_notified', 'boolean NOT NULL DEFAULT false');
    await add('brand_settings', 'phone', `varchar(64) NOT NULL DEFAULT ''`);
    await add('brand_settings', 'hours', `varchar(160) NOT NULL DEFAULT ''`);
    await add('brand_settings', 'hours_en', `varchar(160) NOT NULL DEFAULT ''`);
    await add('appointments', 'meta', `jsonb NOT NULL DEFAULT '{}'::jsonb`);
    await add('visits', 'meta', `jsonb NOT NULL DEFAULT '{}'::jsonb`);
    await add('doctor_notes', 'title', `varchar(200) NOT NULL DEFAULT ''`);
    await add('doctor_notes', 'color', `varchar(32) NOT NULL DEFAULT ''`);
    await add('doctor_notes', 'pinned', 'boolean NOT NULL DEFAULT false');
    await add('doctor_notes', 'updated_at', 'timestamptz NOT NULL DEFAULT now()');
    await q.query(`
      CREATE TABLE IF NOT EXISTS "doctor_tasks" (
        "id" SERIAL PRIMARY KEY,
        "doctor_id" int NOT NULL,
        "patient_id" int NULL,
        "title" varchar(300) NOT NULL,
        "note" text NOT NULL DEFAULT '',
        "due" date NULL,
        "priority" varchar(32) NOT NULL DEFAULT 'عادي',
        "done" boolean NOT NULL DEFAULT false,
        "done_at" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )`);

    await q.query(`
      CREATE TABLE IF NOT EXISTS "refunds" (
        "id" SERIAL PRIMARY KEY,
        "invoice_id" int NULL,
        "patient_id" int NULL,
        "user_id" int NULL,
        "amount" numeric(12,2) NOT NULL DEFAULT 0,
        "value" numeric(12,2) NOT NULL DEFAULT 0,
        "lines" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "method" varchar(64) NOT NULL DEFAULT 'نقد',
        "reason" varchar(500) NOT NULL DEFAULT '',
        "is_auto" boolean NOT NULL DEFAULT false,
        "close_id" int NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )`);
    // refunds/expenses may pre-exist as report stubs (id, amount, created_at)
    await add('refunds', 'invoice_id', 'int NULL');
    await add('refunds', 'patient_id', 'int NULL');
    await add('refunds', 'user_id', 'int NULL');
    await add('refunds', 'value', 'numeric(12,2) NOT NULL DEFAULT 0');
    await add('refunds', 'lines', `jsonb NOT NULL DEFAULT '[]'::jsonb`);
    await add('refunds', 'method', `varchar(64) NOT NULL DEFAULT 'نقد'`);
    await add('refunds', 'reason', `varchar(500) NOT NULL DEFAULT ''`);
    await add('refunds', 'is_auto', 'boolean NOT NULL DEFAULT false');
    await add('refunds', 'close_id', 'int NULL');
    await q.query(`CREATE INDEX IF NOT EXISTS "idx_refunds_invoice_id" ON "refunds" ("invoice_id")`);
    await q.query(`CREATE INDEX IF NOT EXISTS "idx_refunds_close_id" ON "refunds" ("close_id")`);
    await q.query(`
      CREATE TABLE IF NOT EXISTS "expenses" (
        "id" SERIAL PRIMARY KEY,
        "category" varchar(120) NOT NULL,
        "description" varchar(500) NOT NULL,
        "amount" numeric(12,2) NOT NULL DEFAULT 0,
        "method" varchar(64) NOT NULL DEFAULT 'نقد',
        "ref" varchar(120) NOT NULL DEFAULT '',
        "user_id" int NULL,
        "is_void" boolean NOT NULL DEFAULT false,
        "void_reason" varchar(255) NULL,
        "void_by" int NULL,
        "void_at" timestamptz NULL,
        "close_id" int NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )`);
    await add('expenses', 'category', `varchar(120) NOT NULL DEFAULT ''`);
    await add('expenses', 'description', `varchar(500) NOT NULL DEFAULT ''`);
    await add('expenses', 'method', `varchar(64) NOT NULL DEFAULT 'نقد'`);
    await add('expenses', 'ref', `varchar(120) NOT NULL DEFAULT ''`);
    await add('expenses', 'user_id', 'int NULL');
    await add('expenses', 'is_void', 'boolean NOT NULL DEFAULT false');
    await add('expenses', 'void_reason', 'varchar(255) NULL');
    await add('expenses', 'void_by', 'int NULL');
    await add('expenses', 'void_at', 'timestamptz NULL');
    await add('expenses', 'close_id', 'int NULL');
    await q.query(`CREATE INDEX IF NOT EXISTS "idx_expenses_close_id" ON "expenses" ("close_id")`);
    await q.query(`
      CREATE TABLE IF NOT EXISTS "cash_closes" (
        "id" SERIAL PRIMARY KEY,
        "user_id" int NULL,
        "opening" numeric(12,2) NOT NULL DEFAULT 0,
        "cash_in" numeric(12,2) NOT NULL DEFAULT 0,
        "cash_refunds" numeric(12,2) NOT NULL DEFAULT 0,
        "cash_expenses" numeric(12,2) NOT NULL DEFAULT 0,
        "expected" numeric(12,2) NOT NULL DEFAULT 0,
        "counted" numeric(12,2) NOT NULL DEFAULT 0,
        "diff" numeric(12,2) NOT NULL DEFAULT 0,
        "deposit" numeric(12,2) NOT NULL DEFAULT 0,
        "carry" numeric(12,2) NOT NULL DEFAULT 0,
        "other" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "n_in" int NOT NULL DEFAULT 0,
        "n_ref" int NOT NULL DEFAULT 0,
        "n_exp" int NOT NULL DEFAULT 0,
        "collected" numeric(12,2) NOT NULL DEFAULT 0,
        "refunded" numeric(12,2) NOT NULL DEFAULT 0,
        "spent" numeric(12,2) NOT NULL DEFAULT 0,
        "net" numeric(12,2) NOT NULL DEFAULT 0,
        "from_date" date NULL,
        "to_date" date NULL,
        "note" varchar(500) NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now()
      )`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS "cash_closes"`);
    await q.query(`DROP TABLE IF EXISTS "expenses"`);
    await q.query(`DROP TABLE IF EXISTS "refunds"`);
    const drop = async (table: string, col: string) => {
      await q.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "${col}"`);
    };
    await q.query(`DROP INDEX IF EXISTS "uq_medicines_barcode"`);
    for (const c of ['doctor_id', 'clinic_id', 'appt_id', 'is_pre', 'is_auto', 'type', 'pay_ask', 'returns', 'user_id'])
      await drop('invoices', c);
    for (const c of ['is_void', 'void_reason', 'void_by', 'void_at', 'close_id', 'is_auto']) await drop('payments', c);
    for (const c of ['generic', 'barcode']) await drop('medicines', c);
    await drop('stock_movements', 'reason');
    for (const c of ['phone', 'address', 'note']) await drop('suppliers', c);
    for (const c of ['category', 'unit', 'supplier_id']) await drop('supplies', c);
    for (const c of ['reason', 'user_id']) await drop('supply_movements', c);
    for (const c of ['phone', 'hours', 'hours_en']) await drop('brand_settings', c);
    await drop('appointments', 'meta');
    await drop('visits', 'meta');
    await q.query(`DROP TABLE IF EXISTS "doctor_tasks"`);
    for (const c of ['title', 'color', 'pinned', 'updated_at']) await drop('doctor_notes', c);
    await drop('prescriptions', 'pay_notified');
    for (const c of ['seen', 'received_at', 'pay_warn']) await drop('lab_requests', c);
    for (const c of ['specialty_id', 'pref', 'urgent', 'booked_appt_id']) await drop('waitlist', c);
    for (const c of ['show_on_site', 'specialty_id', 'name_en', 'icon', 'description', 'desc_en']) await drop('services', c);
    await drop('notifications', 'read_by');
    await drop('services', 'active');
    await drop('doctors', 'schedule');
    await drop('notifications', 'target_user_id');
  }
}
