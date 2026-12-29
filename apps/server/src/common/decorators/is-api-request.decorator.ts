import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { JwtType } from '../../core/auth/dto/jwt-payload';

// browsers send their own page changes to open tabs, API clients cannot
export const IsApiRequest = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): boolean =>
    ctx.switchToHttp().getRequest().user.authType !== JwtType.ACCESS,
);
