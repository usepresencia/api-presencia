export interface EmailIntegrationConnection {
    id: string;
    tenantId: string;
    professionalProfileId: string;
    provider: 'gmail' | 'outlook';
    refreshToken: string;
    accessToken: string | null;
    accessTokenExpiresAt: Date | null;
    gmailPubSubTopic: string | null;
    gmailEmailAddress: string | null;
    gmailHistoryId: string | null;
    graphSubscriptionId: string | null;
    graphSubscriptionExp: Date | null;
}

export interface IEmailIntegrationConnectionRepository {
    findByProfessionalAndProvider(
        tenantId: string,
        professionalProfileId: string,
        provider: 'gmail' | 'outlook',
    ): Promise<EmailIntegrationConnection | null>;

    findById(id: string): Promise<EmailIntegrationConnection | null>;

    findByGraphSubscriptionId(subscriptionId: string): Promise<EmailIntegrationConnection | null>;

    save(connection: EmailIntegrationConnection): Promise<void>;

    updateTokens(
        id: string,
        data: { accessToken: string; accessTokenExpiresAt: Date },
    ): Promise<void>;

    updateGmailHistoryId(id: string, historyId: string): Promise<void>;

    updateGmailEmailAddress(id: string, emailAddress: string): Promise<void>;

    updateGraphSubscription(
        id: string,
        data: { graphSubscriptionId: string; graphSubscriptionExp: Date },
    ): Promise<void>;

    delete(id: string): Promise<void>;

    findAllByProfessional(
        tenantId: string,
        professionalProfileId: string,
    ): Promise<EmailIntegrationConnection[]>;

    findAllExpiringGraphSubscriptions(before: Date): Promise<EmailIntegrationConnection[]>;

    findAllGmailConnectionsUpdatedBefore(before: Date): Promise<EmailIntegrationConnection[]>;
}
