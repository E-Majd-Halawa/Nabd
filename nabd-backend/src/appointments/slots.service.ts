import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Appointment } from '../entities/clinical.entities';
import { isFriday, today } from '../common/dates';
import { SettingsService } from '../settings/settings.service';

@Injectable()
export class SlotsService {
  constructor(
    @InjectRepository(Appointment) private readonly appts: Repository<Appointment>,
    @Optional() private readonly settings?: SettingsService,
  ) {}

  async workHours(): Promise<{ open: number; close: number }> {
    if (this.settings) {
      // Unified source: ClinicSetting (Home admin) controls booking slots; brand hours
      // are internal only and no longer affect slot generation.
      return this.settings.getWorkHours();
    }
    // default 8-17 (same as ClinicSetting defaults)
    return { open: 8, close: 17 };
  }

  async free(doctorId: number, date: string): Promise<string[]> {
    if (isFriday(date)) return [];
    if (date < today()) return [];
    const { open, close } = await this.workHours();
    const slots: string[] = [];
    for (let h = open; h < close; h++) {
      for (const m of [0, 30]) {
        const t = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
        slots.push(t);
      }
    }
    const taken = await this.appts.find({ where: { doctorId, date, active: true } });
    const takenSet = new Set(taken.map((a) => a.time));
    return slots.filter((s) => !takenSet.has(s));
  }

  async isValidSlot(doctorId: number, date: string, time: string): Promise<boolean> {
    const free = await this.free(doctorId, date);
    return free.includes(time);
  }

  async grid(doctorId: number, date: string) {
    const free = await this.free(doctorId, date);
    const all = await this.appts.find({ where: { doctorId, date, active: true } });
    return { date, doctorId, free, booked: all };
  }
}
