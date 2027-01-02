import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AppSetting, BrandSetting } from '../entities/ops.entities';
import { Appointment } from '../entities/clinical.entities';
import { Service } from '../entities/catalog.entities';
import { UserRole } from '../entities/core.entities';
import { BrandDto } from './brand.dto';
import { BillingDto } from './billing.dto';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { today } from '../common/dates';
import { HomeSettingsService } from './home-settings.service';
import { ReviewsService } from './reviews.service';
import { writeSettingsAudit } from './settings-audit';

const DEFAULT_BRAND = { name: '', logo: '', open: 9, close: 17, phone: '', hours: '', hoursEn: '' };

function toMinutes(t: string): number {
  const [h, m] = t.split(':').map((x) => Number(x));
  return h * 60 + (m || 0);
}

@Injectable()
export class SettingsService {
  private readonly logger = new Logger(SettingsService.name);

  constructor(
    @InjectRepository(BrandSetting) private readonly repo: Repository<BrandSetting>,
    @InjectRepository(AppSetting) private readonly settings: Repository<AppSetting>,
    @InjectRepository(Service) private readonly services: Repository<Service>,
    @InjectDataSource() private readonly ds: DataSource,
    private readonly realtime: RealtimeGateway,
    private readonly home: HomeSettingsService,
    private readonly reviews: ReviewsService,
  ) {}

  async getBrand() {
    const row = await this.repo.findOne({ where: { id: 1 } });
    if (!row) return { ...DEFAULT_BRAND };
    return {
      name: row.name,
      logo: row.logo,
      open: row.open,
      close: row.close,
      phone: row.phone ?? '',
      hours: row.hours ?? '',
      hoursEn: row.hoursEn ?? '',
    };
  }

  /** Unified work hours: ClinicSetting (Home admin) is the single source for public display and booking slots. */
  async getWorkHours() {
    return this.home.getWorkHours();
  }

  /** Unified contact/hours summary for the public catalog payload. */
  async getSiteSummary() {
    return this.home.getSiteSummary();
  }

  async getPublic() {
    const b = await this.getBrand();
    const site = await this.home.getPublicSiteSettings();
    const reviews = await this.reviews.getPublicReviews();
    // Unified source (MODIFICATIONS-HOME item 4): ClinicSetting (Home admin) controls
    // public hours and logo. BrandSetting stays internal for clinic name/billing and its
    // logo is never exposed here; AI secrets are never exposed either.
    return {
      name: b.name,
      open: site.open_hr,
      close: site.close_hr,
      ...site,
      ...reviews,
    };
  }

  async getBilling() {
    const row = await this.settings.findOne({ where: { key: 'billing' } });
    const raw = (row?.value as { visitServiceId?: unknown } | null | undefined)?.visitServiceId;
    const id = Number(raw);
    return { visitServiceId: Number.isInteger(id) && id > 0 ? id : null };
  }

  async updateBilling(userId: number, dto: BillingDto) {
    return this.ds.transaction(async (m) => {
      const service = await m.getRepository(Service).findOne({ where: { id: dto.visitServiceId } });
      if (!service) {
        throw new HttpException({ code: 'service_not_found', message: 'service not found' }, HttpStatus.BAD_REQUEST);
      }
      const rows = await m.query<Array<{ value: unknown }>>(`SELECT "value" FROM "app_settings" WHERE "key" = $1 FOR UPDATE`, ['billing']);
      const old = rows[0]?.value ?? null;
      await m.query(
        `INSERT INTO "app_settings" ("key","value","updated_at")
         VALUES ($1, $2::jsonb, now())
         ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value", "updated_at" = now()`,
        ['billing', JSON.stringify({ visitServiceId: service.id })],
      );
      await writeSettingsAudit(m, 'billing', 'UPDATE', old, { visitServiceId: service.id }, userId);
      return { visitServiceId: service.id };
    });
  }

  private validateLogo(logo: string) {
    if (logo === '') return;
    const m = logo.match(/^data:image\/(png|jpeg|webp);base64,(.+)$/);
    if (!m) {
      throw new HttpException({ code: 'invalid_logo', message: 'invalid logo' }, HttpStatus.BAD_REQUEST);
    }
    let buf: Buffer;
    try {
      buf = Buffer.from(m[2], 'base64');
    } catch {
      throw new HttpException({ code: 'invalid_logo', message: 'invalid logo' }, HttpStatus.BAD_REQUEST);
    }
    // verify it decodes cleanly
    if (buf.length === 0 || buf.toString('base64').replace(/=+$/, '') !== m[2].replace(/=+$/, '')) {
      throw new HttpException({ code: 'invalid_logo', message: 'invalid logo' }, HttpStatus.BAD_REQUEST);
    }
    if (buf.length > 512 * 1024) {
      throw new HttpException({ code: 'invalid_logo', message: 'invalid logo' }, HttpStatus.BAD_REQUEST);
    }
  }

  async updateBrand(userId: number, dto: BrandDto) {
    this.validateLogo(dto.logo);
    if (dto.open >= dto.close) {
      throw new HttpException({ code: 'invalid_hours', message: 'invalid hours' }, HttpStatus.BAD_REQUEST);
    }

    const changedKeys: string[] = [];
    let outsideHours = 0;

    await this.ds.transaction(async (m) => {
      const repo = m.getRepository(BrandSetting);
      const apptRepo = m.getRepository(Appointment);
      await m.query(`INSERT INTO "brand_settings" ("id") VALUES (1) ON CONFLICT ("id") DO NOTHING`);
      const row = await repo.createQueryBuilder('b').setLock('pessimistic_write').where('b.id = :id', { id: 1 }).getOne();
      if (!row) {
        throw new HttpException({ code: 'internal_error' }, HttpStatus.INTERNAL_SERVER_ERROR);
      }
      const old = {
        name: row.name,
        open: row.open,
        close: row.close,
        hasLogo: Boolean(row.logo),
      };
      if (row.name !== dto.name) changedKeys.push('name');
      if (row.open !== dto.open) changedKeys.push('open');
      if (row.close !== dto.close) changedKeys.push('close');
      if (row.logo !== dto.logo) changedKeys.push('logo');

      row.name = dto.name;
      row.logo = dto.logo;
      row.open = dto.open;
      row.close = dto.close;
      if (dto.phone !== undefined) row.phone = dto.phone;
      if (dto.hours !== undefined) row.hours = dto.hours;
      if (dto.hoursEn !== undefined) row.hoursEn = dto.hoursEn;
      await repo.save(row);
      await writeSettingsAudit(
        m,
        'brand',
        'UPDATE',
        old,
        { name: row.name, open: row.open, close: row.close, hasLogo: Boolean(row.logo) },
        userId,
      );

      // count future active appointments now outside the new hours
      const clinicToday = today();
      const appts = await apptRepo.find({ where: { active: true } });
      for (const a of appts) {
        if (a.date < clinicToday) continue;
        const mins = toMinutes(a.time);
        if (mins < dto.open * 60 || mins >= dto.close * 60) outsideHours += 1;
      }
    });

    const saved = await this.getBrand();

    // audit (best-effort, no audit_log table in this scaffold)
    this.logger.log(
      `settings.brand.update userId=${userId} keys=${changedKeys.join(',') || 'none'} logoChanged=${changedKeys.includes('logo')}`,
    );

    // broadcast after commit
    this.realtime.broadcastDocUpsert('settings', { key: 'brand', ...saved }, [
      UserRole.ADMIN,
      UserRole.RECEPTION,
      UserRole.DOCTOR,
      UserRole.PHARMACIST,
      UserRole.LAB,
      UserRole.PURCHASING,
    ]);

    return { ...saved, outsideHours };
  }
}
