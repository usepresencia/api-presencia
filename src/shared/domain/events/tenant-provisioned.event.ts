export class TenantProvisionedEvent {
    constructor(
        public readonly tenantId: string,
        public readonly niche?: string,
    ) {}
}
