import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put } from '@nestjs/common';
import { CatalogService } from './catalog.service';
import { Perm } from '../common/decorators';
import { Clinic, Specialty, Nationality, Service } from '../entities/catalog.entities';
import { Doctor } from '../entities/clinical.entities';
import { UserCreateDto } from './user-create.dto';
import { UserUpdateDto } from './user-update.dto';

@Controller('catalog')
export class CatalogController {
  constructor(private readonly svc: CatalogService) {}

  // Clinics
  @Perm('catalog.view')
  @Get('clinics')
  clinics() {
    return this.svc.clinicsList();
  }
  @Perm('manage') @Post('clinics') clinicCreate(@Body() dto: Partial<Clinic>) {
    return this.svc.clinicCreate(dto);
  }
  @Perm('manage') @Put('clinics/:id') clinicUpdate(@Param('id', ParseIntPipe) id: number, @Body() dto: Partial<Clinic>) {
    return this.svc.clinicUpdate(id, dto);
  }
  @Perm('manage') @Delete('clinics/:id') clinicDelete(@Param('id', ParseIntPipe) id: number) {
    return this.svc.clinicDelete(id);
  }

  // Specialties
  @Perm('catalog.view')
  @Get('specialties')
  specialties() {
    return this.svc.specialtiesList();
  }
  @Perm('manage') @Post('specialties') specialtyCreate(@Body() dto: Partial<Specialty>) {
    return this.svc.specialtyCreate(dto);
  }
  @Perm('manage') @Put('specialties/:id') specialtyUpdate(@Param('id', ParseIntPipe) id: number, @Body() dto: Partial<Specialty>) {
    return this.svc.specialtyUpdate(id, dto);
  }
  @Perm('manage') @Delete('specialties/:id') specialtyDelete(@Param('id', ParseIntPipe) id: number) {
    return this.svc.specialtyDelete(id);
  }
  // Users
  @Perm('manage') @Get('users') users() {
    return this.svc.usersList();
  }
  @Perm('manage') @Post('users') userCreate(@Body() dto: UserCreateDto) {
    return this.svc.userCreate(dto);
  }
  @Perm('manage') @Put('users/:id') userUpdate(@Param('id', ParseIntPipe) id: number, @Body() dto: UserUpdateDto) {
    return this.svc.userUpdate(id, dto);
  }
  @Perm('manage') @HttpCode(200) @Delete('users/:id') userDelete(@Param('id', ParseIntPipe) id: number) {
    return this.svc.userDelete(id);
  }

  // Nationalities
  @Perm('catalog.view')
  @Get('nationalities')
  nationalities() {
    return this.svc.nationalitiesList();
  }
  @Perm('manage') @Post('nationalities') nationalityCreate(@Body() dto: Partial<Nationality>) {
    return this.svc.nationalityCreate(dto);
  }
  @Perm('manage') @Put('nationalities/:id') nationalityUpdate(@Param('id', ParseIntPipe) id: number, @Body() dto: Partial<Nationality>) {
    return this.svc.nationalityUpdate(id, dto);
  }
  @Perm('manage') @Delete('nationalities/:id') nationalityDelete(@Param('id', ParseIntPipe) id: number) {
    return this.svc.nationalityDelete(id);
  }

  // Services
  @Perm('catalog.view')
  @Get('services')
  services() {
    return this.svc.servicesList();
  }
  @Perm('manage') @Post('services') serviceCreate(@Body() dto: Partial<Service>) {
    return this.svc.serviceCreate(dto);
  }
  @Perm('manage') @Put('services/:id') serviceUpdate(@Param('id', ParseIntPipe) id: number, @Body() dto: Partial<Service>) {
    return this.svc.serviceUpdate(id, dto);
  }
  @Perm('manage') @Delete('services/:id') serviceDelete(@Param('id', ParseIntPipe) id: number) {
    return this.svc.serviceDelete(id);
  }

  // Doctors
  @Perm('catalog.view')
  @Get('doctors')
  doctors() {
    return this.svc.doctorsList();
  }
  @Perm('manage') @Post('doctors') doctorCreate(@Body() dto: Partial<Doctor>) {
    return this.svc.doctorCreate(dto);
  }
  @Perm('manage') @Put('doctors/:id') doctorUpdate(@Param('id', ParseIntPipe) id: number, @Body() dto: Partial<Doctor>) {
    return this.svc.doctorUpdate(id, dto);
  }
  @Perm('manage') @Delete('doctors/:id') doctorDelete(@Param('id', ParseIntPipe) id: number) {
    return this.svc.doctorDelete(id);
  }
}
