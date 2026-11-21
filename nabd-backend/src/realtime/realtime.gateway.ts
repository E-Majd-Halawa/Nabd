import { WebSocketGateway, WebSocketServer, OnGatewayConnection, OnGatewayDisconnect } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { Injectable } from '@nestjs/common';
import { filterFields } from '../common/permissions';
import { UserRole } from '../entities/core.entities';
import { JwtPayload } from '../common/request.types';

interface AuthedSocket extends Socket {
  user?: { id: number; role: UserRole; doctorId: number | null };
}

@WebSocketGateway({ namespace: '/realtime', cors: { origin: '*' } })
@Injectable()
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  constructor(private readonly jwt: JwtService) {}

  handleConnection(client: AuthedSocket) {
    try {
      const auth = client.handshake.auth as Record<string, unknown>;
      const query = client.handshake.query as Record<string, unknown>;
      const rawToken = auth.token ?? query.token;
      const token = typeof rawToken === 'string' ? rawToken : undefined;
      if (!token) {
        client.disconnect(true);
        return;
      }
      const payload = this.jwt.verify<JwtPayload>(token);
      client.user = { id: payload.sub, role: payload.role, doctorId: payload.did ?? null };
      void client.join(`role:${client.user.role}`);
      if (client.user.doctorId) void client.join(`doc:${client.user.doctorId}`);
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(_client: AuthedSocket) {}

  // Broadcast AFTER transaction commit. Filters fields per role.
  broadcastDocUpsert(tbl: string, doc: Record<string, unknown>, roles: UserRole[]) {
    for (const role of roles) {
      const filtered = tbl === 'settings' ? doc : filterFields(this.entityForTable(tbl), role, doc);
      this.server.to(`role:${role}`).emit('doc:upsert', { tbl, doc: filtered });
    }
  }

  broadcastToRoles(roles: UserRole[], event: string, payload: unknown) {
    for (const role of roles) {
      this.server.to(`role:${role}`).emit(event, payload);
    }
  }

  private entityForTable(tbl: string): string {
    // map table -> entity key used in filterFields
    if (tbl === 'patients') return 'patient';
    if (tbl === 'visits') return 'visit';
    return tbl;
  }
}
