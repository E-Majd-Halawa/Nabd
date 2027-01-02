import { Controller, Get, Post, Patch, Delete, Param, Body, ParseIntPipe, Query, Req } from '@nestjs/common';
import { Perm } from '../common/decorators';
import { AuthedRequest } from '../common/request.types';
import { DoctorWorkspaceService } from './doctor-workspace.service';

@Controller('me')
export class DoctorWorkspaceController {
  constructor(private readonly svc: DoctorWorkspaceService) {}

  @Perm('tasks')
  @Get('tasks')
  listTasks(@Req() req: AuthedRequest) {
    return this.svc.listTasks(req.user);
  }

  @Perm('tasks')
  @Post('tasks')
  createTask(@Req() req: AuthedRequest, @Body() dto: Record<string, unknown>) {
    return this.svc.createTask(req.user, dto ?? {});
  }

  @Perm('tasks')
  @Patch('tasks/:id')
  patchTask(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: Record<string, unknown>) {
    return this.svc.patchTask(req.user, id, dto ?? {});
  }

  @Perm('tasks')
  @Delete('tasks/:id')
  deleteTask(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.deleteTask(req.user, id);
  }

  @Perm('tasks')
  @Get('notes')
  listNotes(@Req() req: AuthedRequest, @Query('patientId') patientId?: string) {
    return this.svc.listNotes(req.user, patientId ? Number(patientId) : undefined);
  }

  @Perm('tasks')
  @Post('notes')
  createNote(@Req() req: AuthedRequest, @Body() dto: Record<string, unknown>) {
    return this.svc.createNote(req.user, dto ?? {});
  }

  @Perm('tasks')
  @Patch('notes/:id')
  patchNote(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: Record<string, unknown>) {
    return this.svc.patchNote(req.user, id, dto ?? {});
  }

  @Perm('tasks')
  @Delete('notes/:id')
  deleteNote(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.deleteNote(req.user, id);
  }
}
