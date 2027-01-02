import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Appointment, Doctor } from '../entities/clinical.entities';
import { isFriday, today } from '../common/dates';
import { SettingsService } from '../settings/settings.service';

@Injectable()
export class SlotsService {
  constructor(
    @InjectRepository(Appointment) private readonly appts: Repository<Appointment>,
    @Optional() private readonly settings?: SettingsService,
    @Optional() @InjectRepository(Doctor) private readonly doctors?: Repository<Doctor>,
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
    if (date < today()) return [];
    let { open, close } = await this.workHours();
    let step = 30;
    // Per-doctor schedule overrides clinic hours; absent schedule = clinic
    // hours with Friday closed (legacy behaviour).
    const doctor = this.doctors ? await this.doctors.findOne({ where: { id: doctorId } }) : null;
    const schedule = doctor?.schedule ?? null;
    if (schedule && Array.isArray(schedule.days) && schedule.days.length) {
      const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
      if (!schedule.days.includes(weekday)) return [];
    } else if (isFriday(date)) {
      return [];
    }
    if (schedule) {
      if (Number.isInteger(schedule.open) && schedule.open! >= 0 && schedule.open! <= 23) open = schedule.open!;
      if (Number.isInteger(schedule.close) && schedule.close! > open && schedule.close! <= 24) close = schedule.close!;
      if (schedule.slotMinutes && [15, 20, 30, 60].includes(schedule.slotMinutes)) step = schedule.slotMinutes;
    }
    const slots: string[] = [];
    for (let mins = open * 60; mins < close * 60; mins += step) {
      slots.push(`${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`);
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
