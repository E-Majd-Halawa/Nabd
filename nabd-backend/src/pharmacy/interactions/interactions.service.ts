import { Injectable, BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { DrugInteraction } from './interaction.entity';
import { norm } from '../../common/text';
import { isUniqueViolation } from '../../common/db-errors';
import fs from 'node:fs';
import path from 'node:path';

export interface InteractionResult {
  a: string;
  b: string;
  severity: 'warn' | 'severe';
  note: string;
}

interface SeedData {
  groups: Record<string, string[]>;
  pairs: Array<{ a: string; b: string; severity: 'warn' | 'severe'; message: string }>;
  duplicates: Array<{ group: string; message: string }>;
}

// Load the seed dataset (ported verbatim from frontend/public/ClinicWeb/js/interactions.js).
const seedPath = path.join(__dirname, 'interactions.seed.json');
const SEED: SeedData = JSON.parse(fs.readFileSync(seedPath, 'utf8')) as SeedData;

export function groupsOf(text: string, groups: Record<string, string[]>): string[] {
  const t = norm(text);
  return Object.keys(groups).filter((g) => (groups[g] || []).some((term) => t.includes(norm(term))));
}

/**
 * Pure matching function (ported from frontend interactions.js `check`).
 * Returns interactions sorted severe-first.
 */
export function checkInteractions(
  items: Array<{ name: string; medicineId: number }>,
  medicineLookup: (id: number) => { allergyKeys?: string | null } | undefined,
  dbRows: Array<{ keyA: string; keyB: string; severity: string; note: string | null }>,
): InteractionResult[] {
  const T = items.map((it) => {
    const med = medicineLookup(it.medicineId);
    return norm((it.name || '') + ' ' + (med?.allergyKeys || ''));
  });

  const out: InteractionResult[] = [];
  const seen = new Set<string>();
  const add = (i: number, j: number, severity: 'warn' | 'severe', note: string) => {
    const key = `${Math.min(i, j)}-${Math.max(i, j)}-${severity}-${note}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ a: items[i].name, b: items[j].name, severity, note });
  };

  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const gi = groupsOf(T[i], SEED.groups);
      const gj = groupsOf(T[j], SEED.groups);

      // PAIRS
      for (const p of SEED.pairs) {
        if ((gi.includes(p.a) && gj.includes(p.b)) || (gi.includes(p.b) && gj.includes(p.a))) {
          add(i, j, p.severity, p.message);
        }
      }
      // DUP groups
      for (const d of SEED.duplicates) {
        if (gi.includes(d.group) && gj.includes(d.group)) {
          add(i, j, 'warn', 'تداخل دوائي: ' + d.message);
        }
      }
      // same medicine name twice
      if (norm(items[i].name) === norm(items[j].name)) {
        add(i, j, 'warn', 'تكرار دواء: نفس الدواء مرتين');
      }

      // DB rows (admin-managed). Match on group membership or normalized name equality.
      for (const row of dbRows) {
        const ka = norm(row.keyA);
        const kb = norm(row.keyB);
        const iHasKa = gi.includes(ka) || norm(items[i].name) === ka;
        const jHasKb = gj.includes(kb) || norm(items[j].name) === kb;
        const iHasKb = gi.includes(kb) || norm(items[i].name) === kb;
        const jHasKa = gj.includes(ka) || norm(items[j].name) === ka;
        if ((iHasKa && jHasKb) || (iHasKb && jHasKa)) {
          add(i, j, row.severity === 'severe' ? 'severe' : 'warn', row.note || '');
        }
      }
    }
  }

  return out.sort((a, b) => (a.severity === 'severe' ? 0 : 1) - (b.severity === 'severe' ? 0 : 1));
}

@Injectable()
export class InteractionsService {
  constructor(
    @InjectRepository(DrugInteraction) private readonly repo: Repository<DrugInteraction>,
    @InjectDataSource() private readonly ds: DataSource,
  ) {}

  async list() {
    return this.repo.find({ order: { id: 'ASC' }, take: 200 });
  }

  async create(dto: { keyA: string; keyB: string; severity: string; note?: string | null }) {
    const keyA = (dto.keyA || '').trim();
    const keyB = (dto.keyB || '').trim();
    if (!keyA || !keyB || keyA.length > 120 || keyB.length > 120) throw new BadRequestException({ code: 'validation_failed' });
    const note = dto.note === undefined || dto.note === null ? null : String(dto.note);
    if (note !== null && note.length > 2000) throw new BadRequestException({ code: 'validation_failed' });
    const sev = dto.severity === 'severe' ? 'severe' : 'warn';
    const [a, b] = [keyA, keyB].sort();
    try {
      return await this.repo.save(this.repo.create({ keyA: a, keyB: b, severity: sev, note }));
    } catch (e: unknown) {
      if (isUniqueViolation(e)) throw new ConflictException({ code: 'duplicate_interaction' });
      throw e;
    }
  }

  async update(id: number, dto: { keyA?: string; keyB?: string; severity?: string; note?: string | null }) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException();
    if (dto.keyA !== undefined) row.keyA = dto.keyA.trim();
    if (dto.keyB !== undefined) row.keyB = dto.keyB.trim();
    if (!row.keyA || !row.keyB || row.keyA.length > 120 || row.keyB.length > 120)
      throw new BadRequestException({ code: 'validation_failed' });
    if (row.keyA > row.keyB) [row.keyA, row.keyB] = [row.keyB, row.keyA];
    if (dto.severity !== undefined) row.severity = dto.severity === 'severe' ? 'severe' : 'warn';
    if (dto.note !== undefined) {
      const note = dto.note === undefined || dto.note === null ? null : String(dto.note);
      if (note !== null && note.length > 2000) throw new BadRequestException({ code: 'validation_failed' });
      row.note = note;
    }
    try {
      return await this.repo.save(row);
    } catch (e: unknown) {
      if (isUniqueViolation(e)) throw new ConflictException({ code: 'duplicate_interaction' });
      throw e;
    }
  }

  async remove(id: number) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) return false;
    await this.repo.remove(row);
    return true;
  }

  async checkForItems(
    items: Array<{ name: string; medicineId: number }>,
    medicineLookup: (id: number) => { allergyKeys?: string | null } | undefined,
  ) {
    const dbRows = await this.repo.find({ take: 200 });
    return checkInteractions(items, medicineLookup, dbRows);
  }
}
