import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Appointment, Doctor, Patient, Visit, VISIT_STATUS } from '../entities/clinical.entities';
import { today } from '../common/dates';

function firstName(full: string | null | undefined): string {
  if (!full) return '';
  return String(full).trim().split(/\s+/)[0] || '';
}

interface QueueWaitingItem {
  apptId: number;
  firstName: string;
  ticketNo: number | null;
  arrivedAt: Date | null;
  time: string;
}

export interface QueueDoctor {
  doctorId: number;
  doctorName: string;
  now: { apptId: number; firstName: string } | null;
  waiting: QueueWaitingItem[];
  booked: number;
  done: number;
}

@Injectable()
export class QueueService {
  constructor(
    @InjectRepository(Appointment) private readonly appts: Repository<Appointment>,
    @InjectRepository(Visit) private readonly visits: Repository<Visit>,
    @InjectRepository(Doctor) private readonly doctors: Repository<Doctor>,
    @InjectRepository(Patient) private readonly patients: Repository<Patient>,
  ) {}

  async today() {
    const day = today();
    const docs = await this.doctors.find({ take: 100 });
    const allAppts = await this.appts.find({ where: { date: day, active: true } });
    const apptIds = allAppts.map((a) => a.id);
    const allVisits = apptIds.length ? await this.visits.find({ where: { apptId: In(apptIds) } }) : [];
    const patientIds = [...new Set(allAppts.map((a) => a.patientId).filter((id): id is number => id !== null))];
    const patients = patientIds.length ? await this.patients.find({ where: { id: In(patientIds) } }) : [];
    const firstNameById = new Map(patients.map((p) => [p.id, firstName(p.name)]));
    const visitByAppt = new Map(allVisits.map((v) => [v.apptId, v]));
    const nameOf = (pid: number | null) => (pid ? (firstNameById.get(pid) ?? '') : '');

    const result: QueueDoctor[] = [];
    for (const d of docs) {
      const mine = allAppts.filter((a) => a.doctorId === d.id);
      if (mine.length === 0) continue;
      const vOf = (a: Appointment) => visitByAppt.get(a.id);
      const live = mine.filter((a) => a.status !== 'ملغي' && a.status !== 'لم يحضر');
      const runningVisit = allVisits.find(
        (v) => v.doctorId === d.id && v.status === VISIT_STATUS.RUNNING && live.some((a) => a.id === v.apptId),
      );
      const runningAppt = runningVisit ? mine.find((a) => a.id === runningVisit.apptId) : null;

      const waitingSorted = live
        .filter((a) => {
          const v = vOf(a);
          return !v && a.status === 'تم الحضور';
        })
        .sort((a, b) => {
          const ta = a.arrivedAt ? new Date(a.arrivedAt).getTime() : Infinity;
          const tb = b.arrivedAt ? new Date(b.arrivedAt).getTime() : Infinity;
          if (ta !== tb) return ta - tb;
          return (a.time || '').localeCompare(b.time || '');
        });

      const waiting: QueueWaitingItem[] = waitingSorted.map((a) => ({
        apptId: a.id,
        firstName: nameOf(a.patientId),
        ticketNo: a.ticketNo,
        arrivedAt: a.arrivedAt,
        time: a.time,
      }));

      const bookedCount = live.filter((a) => {
        const v = vOf(a);
        return !v && a.status === 'محجوز';
      }).length;
      const doneCount = live.filter((a) => {
        const v = vOf(a);
        return v && v.status === VISIT_STATUS.DONE;
      }).length;

      result.push({
        doctorId: d.id,
        doctorName: d.name,
        now: runningAppt ? { apptId: runningAppt.id, firstName: nameOf(runningAppt.patientId) } : null,
        waiting,
        booked: bookedCount,
        done: doneCount,
      });
    }
    return result;
  }
}
