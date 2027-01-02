import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { Certificate, ClinicSetting } from '../entities/ops.entities';
import { cleanPlainText, escapeHtml } from '../common/html';
import {
  AboutDto,
  AddressDto,
  AiSettingsDto,
  CertificateDto,
  CertificateUpdateDto,
  ContactDto,
  HeroImageDto,
  HoursDto,
  LogoDto,
  MapDto,
  SectionDto,
} from './site.dto';
import { validateImageDataUrl } from './validation';
import { validateAiBaseUrl } from './url-guard';
import { encryptSecret } from './secret-box';
import { writeSettingsAudit } from './settings-audit';

function fail(code: string, status: HttpStatus = HttpStatus.BAD_REQUEST): never {
  throw new HttpException({ code }, status);
}

function digitsOf(value: string | null): string {
  return (value || '').replace(/\D/g, '');
}

function defaultRow(): ClinicSetting {
  const row = new ClinicSetting();
  row.id = 1;
  row.contactPhone = null;
  row.contactEmail = null;
  row.whatsapp = null;
  row.socialFacebook = null;
  row.socialInstagram = null;
  row.socialTwitter = null;
  row.socialTiktok = null;
  row.socialYoutube = null;
  row.addressAr = '';
  row.addressEn = '';
  row.mapLat = null;
  row.mapLng = null;
  row.hoursAr = '';
  row.hoursEn = '';
  row.emergencyHoursAr = null;
  row.emergencyHoursEn = null;
  row.openHr = 8;
  row.closeHr = 17;
  row.logo = '';
  row.heroImage = '';
  row.aboutAr = '';
  row.aboutEn = '';
  row.discoverTitleAr = '';
  row.discoverTitleEn = '';
  row.discoverTextAr = '';
  row.discoverTextEn = '';
  row.discoverPhotos = [];
  row.techTitleAr = '';
  row.techTitleEn = '';
  row.techTextAr = '';
  row.techTextEn = '';
  row.techPhotos = [];
  row.aiEnabled = false;
  row.aiBaseUrl = null;
  row.aiModel = null;
  row.aiApiKeyEnc = null;
  row.updatedAt = new Date();
  return row;
}

function normalizePhone(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') fail('invalid_contact');
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 32 || !/^[0-9+\-\s()]+$/.test(trimmed)) fail('invalid_contact');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) fail('invalid_contact');
  return trimmed;
}

function normalizeWhatsapp(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') fail('invalid_contact');
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 32 || !/^[0-9+\-\s()]+$/.test(trimmed)) fail('invalid_contact');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) fail('invalid_contact');
  return digits;
}

function normalizeEmail(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') fail('invalid_contact');
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) fail('invalid_contact');
  return trimmed;
}

function normalizeSocialUrl(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') fail('invalid_contact');
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 300 || /[\p{Cc}\s]/u.test(trimmed)) fail('invalid_contact');
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    fail('invalid_contact');
  }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) fail('invalid_contact');
  return trimmed;
}

function socialLinksOf(row: ClinicSetting) {
  return {
    facebook: row.socialFacebook,
    instagram: row.socialInstagram,
    twitter: row.socialTwitter,
    tiktok: row.socialTiktok,
    youtube: row.socialYoutube,
  };
}

function photoArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

@Injectable()
export class HomeSettingsService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  private async getRow(): Promise<ClinicSetting> {
    const row = await this.ds.getRepository(ClinicSetting).findOne({ where: { id: 1 } });
    return row ?? defaultRow();
  }

  /** Unified source for public display and booking slots (ClinicSetting; defaults 8-17). */
  async getWorkHours(): Promise<{ open: number; close: number }> {
    const row = await this.getRow();
    return { open: Number(row.openHr), close: Number(row.closeHr) };
  }

  /** Admin-managed contact/hours summary consumed by the public doctors payload. */
  async getSiteSummary() {
    const row = await this.getRow();
    return {
      phone: row.contactPhone ? escapeHtml(row.contactPhone) : '',
      hours: escapeHtml(row.hoursAr),
      hoursEn: escapeHtml(row.hoursEn),
      open: Number(row.openHr),
      close: Number(row.closeHr),
    };
  }

  private async locked(m: EntityManager): Promise<ClinicSetting> {
    await m.query(`INSERT INTO clinic_settings ("id") VALUES (1) ON CONFLICT ("id") DO NOTHING`);
    const row = await m
      .getRepository(ClinicSetting)
      .createQueryBuilder('c')
      .setLock('pessimistic_write')
      .where('c.id = :id', { id: 1 })
      .getOne();
    if (!row) throw new HttpException({ code: 'internal_error' }, HttpStatus.INTERNAL_SERVER_ERROR);
    return row;
  }

  private toAdminView(row: ClinicSetting) {
    return {
      contactPhone: row.contactPhone === null ? null : escapeHtml(row.contactPhone),
      contactEmail: row.contactEmail === null ? null : escapeHtml(row.contactEmail),
      whatsapp: row.whatsapp === null ? null : escapeHtml(row.whatsapp),
      socialLinks: {
        facebook: row.socialFacebook === null ? null : escapeHtml(row.socialFacebook),
        instagram: row.socialInstagram === null ? null : escapeHtml(row.socialInstagram),
        twitter: row.socialTwitter === null ? null : escapeHtml(row.socialTwitter),
        tiktok: row.socialTiktok === null ? null : escapeHtml(row.socialTiktok),
        youtube: row.socialYoutube === null ? null : escapeHtml(row.socialYoutube),
      },
      addressAr: escapeHtml(row.addressAr),
      addressEn: escapeHtml(row.addressEn),
      mapLat: row.mapLat === null ? null : Number(row.mapLat),
      mapLng: row.mapLng === null ? null : Number(row.mapLng),
      hoursAr: escapeHtml(row.hoursAr),
      hoursEn: escapeHtml(row.hoursEn),
      emergencyHoursAr: row.emergencyHoursAr === null ? null : escapeHtml(row.emergencyHoursAr),
      emergencyHoursEn: row.emergencyHoursEn === null ? null : escapeHtml(row.emergencyHoursEn),
      openHr: Number(row.openHr),
      closeHr: Number(row.closeHr),
      logo: row.logo,
      heroImage: row.heroImage,
      aboutAr: escapeHtml(row.aboutAr),
      aboutEn: escapeHtml(row.aboutEn),
      discoverTitleAr: escapeHtml(row.discoverTitleAr),
      discoverTitleEn: escapeHtml(row.discoverTitleEn),
      discoverTextAr: escapeHtml(row.discoverTextAr),
      discoverTextEn: escapeHtml(row.discoverTextEn),
      discoverPhotos: photoArray(row.discoverPhotos),
      techTitleAr: escapeHtml(row.techTitleAr),
      techTitleEn: escapeHtml(row.techTitleEn),
      techTextAr: escapeHtml(row.techTextAr),
      techTextEn: escapeHtml(row.techTextEn),
      techPhotos: photoArray(row.techPhotos),
      aiEnabled: Boolean(row.aiEnabled),
      aiBaseUrl: row.aiBaseUrl === null ? null : escapeHtml(row.aiBaseUrl),
      aiModel: row.aiModel === null ? null : escapeHtml(row.aiModel),
      hasApiKey: Boolean(row.aiApiKeyEnc),
      updatedAt: row.updatedAt,
    };
  }

  private toCertificateView(c: Certificate) {
    return {
      id: c.id,
      title: escapeHtml(c.title),
      issuer: escapeHtml(c.issuer),
      image: c.image ?? null,
      isDemo: Boolean(c.isDemo),
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    };
  }

  private certificateSummary(c: Certificate) {
    return { id: c.id, title: c.title, issuer: c.issuer, hasImage: Boolean(c.image), isDemo: Boolean(c.isDemo) };
  }

  async getAdminSettings() {
    return this.toAdminView(await this.getRow());
  }

  async getAiSettings() {
    const row = await this.getRow();
    return {
      aiEnabled: Boolean(row.aiEnabled),
      aiBaseUrl: row.aiBaseUrl,
      aiModel: row.aiModel,
      hasApiKey: Boolean(row.aiApiKeyEnc),
    };
  }

  async getPublicSiteSettings() {
    const row = await this.getRow();
    const lat = row.mapLat === null ? null : Number(row.mapLat);
    const lng = row.mapLng === null ? null : Number(row.mapLng);
    const certs = await this.ds.getRepository(Certificate).find({ order: { id: 'ASC' } });
    const phoneDigits = digitsOf(row.contactPhone);
    const whatsapp = row.whatsapp ? digitsOf(row.whatsapp) : phoneDigits;
    return {
      contact_phone: row.contactPhone ? escapeHtml(row.contactPhone) : '',
      contact_email: row.contactEmail ? escapeHtml(row.contactEmail) : '',
      whatsapp: whatsapp ? escapeHtml(whatsapp) : '',
      social_links: {
        facebook: row.socialFacebook ? escapeHtml(row.socialFacebook) : '',
        instagram: row.socialInstagram ? escapeHtml(row.socialInstagram) : '',
        twitter: row.socialTwitter ? escapeHtml(row.socialTwitter) : '',
        tiktok: row.socialTiktok ? escapeHtml(row.socialTiktok) : '',
        youtube: row.socialYoutube ? escapeHtml(row.socialYoutube) : '',
      },
      address_ar: escapeHtml(row.addressAr),
      address_en: escapeHtml(row.addressEn),
      map_lat: lat,
      map_lng: lng,
      map_url: lat !== null && lng !== null ? `https://www.google.com/maps?q=${lat},${lng}` : '',
      hours_ar: escapeHtml(row.hoursAr),
      hours_en: escapeHtml(row.hoursEn),
      emergency_hours_ar: row.emergencyHoursAr ? escapeHtml(row.emergencyHoursAr) : '',
      emergency_hours_en: row.emergencyHoursEn ? escapeHtml(row.emergencyHoursEn) : '',
      open_hr: Number(row.openHr),
      close_hr: Number(row.closeHr),
      logo: row.logo || '',
      hero_image: row.heroImage || '',
      about_ar: escapeHtml(row.aboutAr),
      about_en: escapeHtml(row.aboutEn),
      discover_title_ar: escapeHtml(row.discoverTitleAr),
      discover_title_en: escapeHtml(row.discoverTitleEn),
      discover_text_ar: escapeHtml(row.discoverTextAr),
      discover_text_en: escapeHtml(row.discoverTextEn),
      discover_photos: photoArray(row.discoverPhotos),
      tech_title_ar: escapeHtml(row.techTitleAr),
      tech_title_en: escapeHtml(row.techTitleEn),
      tech_text_ar: escapeHtml(row.techTextAr),
      tech_text_en: escapeHtml(row.techTextEn),
      tech_photos: photoArray(row.techPhotos),
      certificates: certs.map((c) => ({
        id: c.id,
        title: escapeHtml(c.title),
        issuer: escapeHtml(c.issuer),
        image: c.image ?? '',
      })),
      ai_enabled: Boolean(row.aiEnabled && row.aiBaseUrl && row.aiApiKeyEnc),
    };
  }

  async listAudit(limitRaw?: string) {
    let limit = Number(limitRaw ?? 50);
    if (!Number.isInteger(limit) || limit < 1) limit = 50;
    limit = Math.min(limit, 100);
    const items = await this.ds.query<Array<Record<string, unknown>>>(
      `SELECT "id", "key", "old_value", "new_value", "user_id", "changed_at", "action"
       FROM settings_audit_log ORDER BY "id" DESC LIMIT $1`,
      [limit],
    );
    return { items };
  }

  async updateContact(userId: number, dto: ContactDto) {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(ClinicSetting);
      const row = await this.locked(m);
      const old = { contactPhone: row.contactPhone, contactEmail: row.contactEmail, whatsapp: row.whatsapp, ...socialLinksOf(row) };

      const phoneIn = dto.phone !== undefined ? dto.phone : dto.contact_phone;
      const emailIn = dto.email !== undefined ? dto.email : dto.contact_email;
      if (phoneIn !== undefined) row.contactPhone = normalizePhone(phoneIn);
      if (emailIn !== undefined) row.contactEmail = normalizeEmail(emailIn);
      if (dto.whatsapp !== undefined) row.whatsapp = normalizeWhatsapp(dto.whatsapp);
      if (dto.facebook !== undefined) row.socialFacebook = normalizeSocialUrl(dto.facebook);
      if (dto.instagram !== undefined) row.socialInstagram = normalizeSocialUrl(dto.instagram);
      if (dto.twitter !== undefined) row.socialTwitter = normalizeSocialUrl(dto.twitter);
      if (dto.tiktok !== undefined) row.socialTiktok = normalizeSocialUrl(dto.tiktok);
      if (dto.youtube !== undefined) row.socialYoutube = normalizeSocialUrl(dto.youtube);

      if (row.whatsapp !== null) {
        if (row.contactPhone === null || digitsOf(row.contactPhone) !== row.whatsapp) {
          fail('whatsapp_mismatch');
        }
      }

      await repo.save(row);
      await writeSettingsAudit(
        m,
        'contact',
        'UPDATE',
        old,
        { contactPhone: row.contactPhone, contactEmail: row.contactEmail, whatsapp: row.whatsapp, ...socialLinksOf(row) },
        userId,
      );
      return this.toAdminView(row);
    });
  }

  async updateSection(userId: number, key: 'discover' | 'tech', dto: SectionDto) {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(ClinicSetting);
      const row = await this.locked(m);
      const old = {
        titleAr: key === 'discover' ? row.discoverTitleAr : row.techTitleAr,
        titleEn: key === 'discover' ? row.discoverTitleEn : row.techTitleEn,
        textAr: key === 'discover' ? row.discoverTextAr : row.techTextAr,
        textEn: key === 'discover' ? row.discoverTextEn : row.techTextEn,
        photoCount: photoArray(key === 'discover' ? row.discoverPhotos : row.techPhotos).length,
      };

      const titleArIn = dto.titleAr !== undefined ? dto.titleAr : dto.title_ar;
      const titleEnIn = dto.titleEn !== undefined ? dto.titleEn : dto.title_en;
      const textArIn = dto.textAr !== undefined ? dto.textAr : dto.text_ar;
      const textEnIn = dto.textEn !== undefined ? dto.textEn : dto.text_en;
      const titleAr = titleArIn === undefined ? old.titleAr : cleanPlainText(titleArIn);
      const titleEn = titleEnIn === undefined ? old.titleEn : cleanPlainText(titleEnIn);
      const textAr = textArIn === undefined ? old.textAr : cleanPlainText(textArIn, { multiline: true });
      const textEn = textEnIn === undefined ? old.textEn : cleanPlainText(textEnIn, { multiline: true });
      if (titleAr.length > 120 || titleEn.length > 120 || textAr.length > 4000 || textEn.length > 4000) fail('invalid_section');

      let photos = photoArray(key === 'discover' ? row.discoverPhotos : row.techPhotos);
      if (dto.photos !== undefined) {
        if (dto.photos === null) {
          photos = [];
        } else {
          if (!Array.isArray(dto.photos) || dto.photos.length > 6) fail('invalid_section');
          for (const photo of dto.photos) {
            if (typeof photo !== 'string' || !photo) fail('invalid_section');
            validateImageDataUrl(photo, 'invalid_section');
          }
          photos = dto.photos;
        }
      }

      if (key === 'discover') {
        row.discoverTitleAr = titleAr;
        row.discoverTitleEn = titleEn;
        row.discoverTextAr = textAr;
        row.discoverTextEn = textEn;
        row.discoverPhotos = photos;
      } else {
        row.techTitleAr = titleAr;
        row.techTitleEn = titleEn;
        row.techTextAr = textAr;
        row.techTextEn = textEn;
        row.techPhotos = photos;
      }
      await repo.save(row);
      await writeSettingsAudit(m, key, 'UPDATE', old, { titleAr, titleEn, textAr, textEn, photoCount: photos.length }, userId);
      return this.toAdminView(row);
    });
  }

  async updateAddress(userId: number, dto: AddressDto) {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(ClinicSetting);
      const row = await this.locked(m);
      const old = { addressAr: row.addressAr, addressEn: row.addressEn };
      const arIn = dto.addressAr !== undefined ? dto.addressAr : dto.address_ar;
      const enIn = dto.addressEn !== undefined ? dto.addressEn : dto.address_en;
      if (arIn !== undefined) row.addressAr = cleanPlainText(arIn);
      if (enIn !== undefined) row.addressEn = cleanPlainText(enIn);
      if (row.addressAr.length > 500 || row.addressEn.length > 500) fail('invalid_contact');
      await repo.save(row);
      await writeSettingsAudit(m, 'address', 'UPDATE', old, { addressAr: row.addressAr, addressEn: row.addressEn }, userId);
      return this.toAdminView(row);
    });
  }

  async updateHours(userId: number, dto: HoursDto) {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(ClinicSetting);
      const row = await this.locked(m);
      const old = {
        hoursAr: row.hoursAr,
        hoursEn: row.hoursEn,
        emergencyHoursAr: row.emergencyHoursAr,
        emergencyHoursEn: row.emergencyHoursEn,
        openHr: row.openHr,
        closeHr: row.closeHr,
      };

      const hoursArIn = dto.hoursAr !== undefined ? dto.hoursAr : dto.hours_ar;
      const hoursEnIn = dto.hoursEn !== undefined ? dto.hoursEn : dto.hours_en;
      const emArIn = dto.emergencyHoursAr !== undefined ? dto.emergencyHoursAr : dto.emergency_hours_ar;
      const emEnIn = dto.emergencyHoursEn !== undefined ? dto.emergencyHoursEn : dto.emergency_hours_en;
      const openIn = dto.openHr !== undefined ? dto.openHr : dto.open_hr;
      const closeIn = dto.closeHr !== undefined ? dto.closeHr : dto.close_hr;

      if (openIn !== undefined && (openIn === null || typeof openIn !== 'number')) fail('invalid_hours');
      if (closeIn !== undefined && (closeIn === null || typeof closeIn !== 'number')) fail('invalid_hours');
      if (hoursArIn !== undefined) row.hoursAr = cleanPlainText(hoursArIn);
      if (hoursEnIn !== undefined) row.hoursEn = cleanPlainText(hoursEnIn);
      if (emArIn !== undefined) row.emergencyHoursAr = cleanPlainText(emArIn) || null;
      if (emEnIn !== undefined) row.emergencyHoursEn = cleanPlainText(emEnIn) || null;
      if (openIn !== undefined) row.openHr = Number(openIn);
      if (closeIn !== undefined) row.closeHr = Number(closeIn);

      const open = Number(row.openHr);
      const close = Number(row.closeHr);
      if (!Number.isInteger(open) || !Number.isInteger(close) || open < 0 || open > 23 || close < 1 || close > 24 || open >= close) {
        fail('invalid_hours');
      }
      if (
        row.hoursAr.length > 64 ||
        row.hoursEn.length > 64 ||
        (row.emergencyHoursAr?.length ?? 0) > 64 ||
        (row.emergencyHoursEn?.length ?? 0) > 64
      ) {
        fail('invalid_hours');
      }

      await repo.save(row);
      await writeSettingsAudit(
        m,
        'hours',
        'UPDATE',
        old,
        {
          hoursAr: row.hoursAr,
          hoursEn: row.hoursEn,
          emergencyHoursAr: row.emergencyHoursAr,
          emergencyHoursEn: row.emergencyHoursEn,
          openHr: row.openHr,
          closeHr: row.closeHr,
        },
        userId,
      );
      return this.toAdminView(row);
    });
  }

  async updateMap(userId: number, dto: MapDto) {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(ClinicSetting);
      const row = await this.locked(m);
      const old = {
        mapLat: row.mapLat === null ? null : Number(row.mapLat),
        mapLng: row.mapLng === null ? null : Number(row.mapLng),
      };
      const latIn = dto.lat !== undefined ? dto.lat : dto.mapLat;
      const lngIn = dto.lng !== undefined ? dto.lng : dto.mapLng;
      if (latIn === undefined || lngIn === undefined) fail('invalid_map');
      if (latIn === null && lngIn === null) {
        row.mapLat = null;
        row.mapLng = null;
      } else {
        if (
          typeof latIn !== 'number' ||
          typeof lngIn !== 'number' ||
          !Number.isFinite(latIn) ||
          !Number.isFinite(lngIn) ||
          latIn < -90 ||
          latIn > 90 ||
          lngIn < -180 ||
          lngIn > 180
        ) {
          fail('invalid_map');
        }
        row.mapLat = latIn.toFixed(7);
        row.mapLng = lngIn.toFixed(7);
      }
      await repo.save(row);
      await writeSettingsAudit(
        m,
        'map',
        'UPDATE',
        old,
        { mapLat: row.mapLat === null ? null : Number(row.mapLat), mapLng: row.mapLng === null ? null : Number(row.mapLng) },
        userId,
      );
      return this.toAdminView(row);
    });
  }

  async updateLogo(userId: number, dto: LogoDto) {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(ClinicSetting);
      const row = await this.locked(m);
      const logo = dto.logo ?? '';
      validateImageDataUrl(logo);
      const old = { hasLogo: Boolean(row.logo) };
      row.logo = logo;
      await repo.save(row);
      await writeSettingsAudit(m, 'logo', 'UPDATE', old, { hasLogo: Boolean(row.logo) }, userId);
      return this.toAdminView(row);
    });
  }

  async updateHeroImage(userId: number, dto: HeroImageDto) {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(ClinicSetting);
      const row = await this.locked(m);
      const heroImage = dto.heroImage ?? '';
      validateImageDataUrl(heroImage);
      const old = { hasHeroImage: Boolean(row.heroImage) };
      row.heroImage = heroImage;
      await repo.save(row);
      await writeSettingsAudit(m, 'hero_image', 'UPDATE', old, { hasHeroImage: Boolean(row.heroImage) }, userId);
      return this.toAdminView(row);
    });
  }

  async updateAbout(userId: number, dto: AboutDto) {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(ClinicSetting);
      const row = await this.locked(m);
      const old = { aboutAr: row.aboutAr, aboutEn: row.aboutEn };
      const arIn = dto.aboutAr !== undefined ? dto.aboutAr : dto.about_ar;
      const enIn = dto.aboutEn !== undefined ? dto.aboutEn : dto.about_en;
      if (arIn !== undefined) row.aboutAr = cleanPlainText(arIn, { multiline: true });
      if (enIn !== undefined) row.aboutEn = cleanPlainText(enIn, { multiline: true });
      await repo.save(row);
      await writeSettingsAudit(m, 'about', 'UPDATE', old, { aboutAr: row.aboutAr, aboutEn: row.aboutEn }, userId);
      return this.toAdminView(row);
    });
  }

  async updateAi(userId: number, dto: AiSettingsDto) {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(ClinicSetting);
      const row = await this.locked(m);
      const old = {
        aiEnabled: Boolean(row.aiEnabled),
        aiBaseUrl: row.aiBaseUrl,
        aiModel: row.aiModel,
        hasApiKey: Boolean(row.aiApiKeyEnc),
      };

      const baseUrlIn = dto.baseUrl !== undefined ? dto.baseUrl : dto.base_url;
      if (baseUrlIn !== undefined) {
        if (baseUrlIn === null || baseUrlIn === '') {
          row.aiBaseUrl = null;
        } else {
          row.aiBaseUrl = validateAiBaseUrl(baseUrlIn);
        }
      }

      if (dto.model !== undefined) {
        if (dto.model === null) {
          row.aiModel = null;
        } else {
          const model = cleanPlainText(dto.model);
          if (!model) row.aiModel = null;
          else if (!/^[A-Za-z0-9._:/-]{1,120}$/.test(model)) fail('invalid_ai_config');
          else row.aiModel = model;
        }
      }

      const keyIn = dto.apiKey !== undefined ? dto.apiKey : dto.api_key;
      const clear = Boolean(dto.clearApiKey ?? dto.clear_api_key ?? false);
      if (clear && keyIn !== undefined && keyIn !== null && String(keyIn).trim() !== '') {
        fail('invalid_ai_config');
      }
      if (clear) {
        row.aiApiKeyEnc = null;
      } else if (keyIn !== undefined && keyIn !== null) {
        if (typeof keyIn !== 'string') fail('invalid_ai_config');
        const trimmed = keyIn.trim();
        if (trimmed.length > 512 || /\p{Cc}/u.test(trimmed)) fail('invalid_ai_config');
        if (trimmed.length > 0) {
          row.aiApiKeyEnc = encryptSecret(trimmed);
        }
      }

      if (dto.enabled !== undefined) row.aiEnabled = Boolean(dto.enabled);
      else if (row.aiBaseUrl === null || row.aiApiKeyEnc === null) row.aiEnabled = false;

      if (row.aiEnabled && (row.aiBaseUrl === null || row.aiApiKeyEnc === null)) {
        fail('ai_not_configured');
      }

      await repo.save(row);
      await writeSettingsAudit(
        m,
        'ai',
        'UPDATE',
        old,
        {
          aiEnabled: Boolean(row.aiEnabled),
          aiBaseUrl: row.aiBaseUrl,
          aiModel: row.aiModel,
          hasApiKey: Boolean(row.aiApiKeyEnc),
        },
        userId,
      );
      return {
        aiEnabled: Boolean(row.aiEnabled),
        aiBaseUrl: row.aiBaseUrl,
        aiModel: row.aiModel,
        hasApiKey: Boolean(row.aiApiKeyEnc),
      };
    });
  }

  async listCertificates() {
    const rows = await this.ds.getRepository(Certificate).find({ order: { id: 'ASC' } });
    return { items: rows.map((c) => this.toCertificateView(c)), total: rows.length };
  }

  async createCertificate(userId: number, dto: CertificateDto) {
    const title = cleanPlainText(dto.title);
    if (!title || title.length > 120) fail('invalid_certificate');
    const issuer = dto.issuer === undefined ? '' : cleanPlainText(dto.issuer);
    if (issuer.length > 120) fail('invalid_certificate');
    let image: string | null = null;
    if (dto.image !== undefined && dto.image !== null && dto.image !== '') {
      validateImageDataUrl(dto.image, 'invalid_certificate');
      image = dto.image;
    }
    const isDemo = Boolean(dto.isDemo ?? dto.is_demo ?? false);
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(Certificate);
      const row = repo.create({ title, issuer, image, isDemo });
      await repo.save(row);
      await writeSettingsAudit(m, 'certificates', 'CREATE', null, this.certificateSummary(row), userId);
      return this.toCertificateView(row);
    });
  }

  async updateCertificate(userId: number, id: number, dto: CertificateUpdateDto) {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(Certificate);
      const row = await repo.createQueryBuilder('c').setLock('pessimistic_write').where('c.id = :id', { id }).getOne();
      if (!row) fail('certificate_not_found', HttpStatus.NOT_FOUND);
      const old = this.certificateSummary(row);
      if (dto.title !== undefined) {
        const title = cleanPlainText(dto.title);
        if (!title || title.length > 120) fail('invalid_certificate');
        row.title = title;
      }
      if (dto.issuer !== undefined) {
        const issuer = cleanPlainText(dto.issuer);
        if (issuer.length > 120) fail('invalid_certificate');
        row.issuer = issuer;
      }
      if (dto.image !== undefined) {
        if (dto.image === null || dto.image === '') {
          row.image = null;
        } else {
          validateImageDataUrl(dto.image, 'invalid_certificate');
          row.image = dto.image;
        }
      }
      const isDemo = dto.isDemo !== undefined ? dto.isDemo : dto.is_demo;
      if (isDemo !== undefined) row.isDemo = Boolean(isDemo);
      await repo.save(row);
      await writeSettingsAudit(m, 'certificates', 'UPDATE', old, this.certificateSummary(row), userId);
      return this.toCertificateView(row);
    });
  }

  async deleteCertificate(userId: number, id: number) {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(Certificate);
      const row = await repo.createQueryBuilder('c').setLock('pessimistic_write').where('c.id = :id', { id }).getOne();
      if (!row) fail('certificate_not_found', HttpStatus.NOT_FOUND);
      const old = this.certificateSummary(row);
      await repo.remove(row);
      await writeSettingsAudit(m, 'certificates', 'DELETE', old, null, userId);
      return { ok: true, deleted: id };
    });
  }

  async deleteDemoCertificates(userId: number) {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(Certificate);
      const rows = await repo.createQueryBuilder('c').setLock('pessimistic_write').where('c.isDemo = true').getMany();
      if (rows.length) await repo.remove(rows);
      await writeSettingsAudit(m, 'certificates', 'DELETE', { ids: rows.map((r) => r.id), count: rows.length }, null, userId);
      return { ok: true, deleted: rows.length };
    });
  }
}
