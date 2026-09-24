import { LlmSecurityMetricsService } from './llm-security-metrics.service';

describe('LlmSecurityMetricsService', () => {
    it('records tool calls and errors', () => {
        const svc = new LlmSecurityMetricsService();
        svc.recordToolCall('t1', true);
        svc.recordToolCall('t1', false);

        const snapshot = svc.snapshot('t1');
        expect(snapshot.toolCalls).toBe(2);
        expect(snapshot.toolCallErrors).toBe(1);
    });

    it('records suspected injections', () => {
        const svc = new LlmSecurityMetricsService();
        svc.recordSuspectedInjection('t1');
        svc.recordSuspectedInjection('t1');

        const snapshot = svc.snapshot('t1');
        expect(snapshot.suspectedInjections).toBe(2);
    });

    it('records guard blocked requests and responses by category', () => {
        const svc = new LlmSecurityMetricsService();
        svc.recordGuardBlockedRequest('t1', 'HEALTH');
        svc.recordGuardBlockedRequest('t1', 'HEALTH');
        svc.recordGuardBlockedResponse('t1', 'INTERNAL');

        const snapshot = svc.snapshot('t1');
        expect(snapshot.guardBlockedRequests.total).toBe(2);
        expect(snapshot.guardBlockedRequests.byCategory.HEALTH).toBe(2);
        expect(snapshot.guardBlockedResponses.total).toBe(1);
        expect(snapshot.guardBlockedResponses.byCategory.INTERNAL).toBe(1);
    });

    it('records grounding retries by outcome', () => {
        const svc = new LlmSecurityMetricsService();
        svc.recordGroundingRetry('t1', 'recovered');
        svc.recordGroundingRetry('t1', 'recovered');
        svc.recordGroundingRetry('t1', 'skipped');

        const counters = svc.snapshotCustomCounters();
        expect(counters.grounding_retry_recovered).toBe(2);
        expect(counters.grounding_retry_skipped).toBe(1);
        expect(counters.grounding_retry_failed).toBeUndefined();
    });
});
