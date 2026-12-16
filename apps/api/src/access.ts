import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
  Module,
} from "@nestjs/common";
import type { Request } from "express";
import { Database } from "./db";
import { permissions, tokenHash } from "./security";
export type Principal = {
  id: string;
  username: string;
  display_name: string;
  role: string;
};
export type AuthRequest = Request & { principal: Principal };
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(@Inject(Database) private db: Database) {}
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AuthRequest>();
    const token = req.cookies?.caosce_session;
    if (typeof token !== "string") throw new UnauthorizedException();
    const { rows } = await this.db.pool.query(
      `SELECT u.id,u.username,u.display_name,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.active`,
      [tokenHash(token)],
    );
    if (!rows[0]) throw new UnauthorizedException();
    req.principal = rows[0];
    return true;
  }
}
export function requirePermission(req: AuthRequest, permission: string) {
  if (!permissions[req.principal.role]?.includes(permission))
    throw new ForbiddenException();
}
@Module({
  providers: [Database, SessionGuard],
  exports: [Database, SessionGuard],
})
export class IdentityModule {}
