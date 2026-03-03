import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export const TenantContext = createParamDecorator((data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    return {
        tenantId: request.tenantId,
        userId: request.user.userId,
        role: request.membershipRole,
    };
});
