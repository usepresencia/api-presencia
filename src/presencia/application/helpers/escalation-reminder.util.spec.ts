import { describe, it, expect } from 'vitest';
import {
    shouldSendEscalationReminder,
    pickEscalationReminderMessage,
    ESCALATION_REMINDER_COOLDOWN_MS,
} from './escalation-reminder.util';

describe('shouldSendEscalationReminder', () => {
    const now = new Date('2026-08-10T15:00:00.000Z');

    it('returns true when never reminded and never escalated (defensive default)', () => {
        expect(shouldSendEscalationReminder(undefined, undefined, now)).toBe(true);
    });

    it('returns true when never reminded but escalatedAt is old enough', () => {
        const escalatedAt = new Date(now.getTime() - 31 * 60 * 1000).toISOString();
        expect(shouldSendEscalationReminder(undefined, escalatedAt, now)).toBe(true);
    });

    it('returns false when escalatedAt is within cooldown and never reminded since', () => {
        const escalatedAt = new Date(now.getTime() - 5 * 60 * 1000).toISOString();
        expect(shouldSendEscalationReminder(undefined, escalatedAt, now)).toBe(false);
    });

    it('returns false when last reminder was sent within the cooldown window', () => {
        const lastReminderAt = new Date(now.getTime() - 10 * 60 * 1000).toISOString();
        expect(shouldSendEscalationReminder(lastReminderAt, undefined, now)).toBe(false);
    });

    it('returns true when last reminder was sent exactly at the cooldown boundary', () => {
        const lastReminderAt = new Date(
            now.getTime() - ESCALATION_REMINDER_COOLDOWN_MS,
        ).toISOString();
        expect(shouldSendEscalationReminder(lastReminderAt, undefined, now)).toBe(true);
    });

    it('returns true when last reminder was sent well beyond the cooldown window', () => {
        const lastReminderAt = new Date(now.getTime() - 45 * 60 * 1000).toISOString();
        expect(shouldSendEscalationReminder(lastReminderAt, undefined, now)).toBe(true);
    });

    it('prefers lastReminderAt over escalatedAt when both are present', () => {
        const escalatedAt = new Date(now.getTime() - 60 * 60 * 1000).toISOString(); // old, would be true
        const lastReminderAt = new Date(now.getTime() - 5 * 60 * 1000).toISOString(); // recent, should be false
        expect(shouldSendEscalationReminder(lastReminderAt, escalatedAt, now)).toBe(false);
    });

    it('returns true for an unparseable timestamp (defensive default)', () => {
        expect(shouldSendEscalationReminder('not-a-date', undefined, now)).toBe(true);
    });
});

describe('pickEscalationReminderMessage', () => {
    it('returns a non-empty string', () => {
        const msg = pickEscalationReminderMessage(0);
        expect(typeof msg).toBe('string');
        expect(msg.length).toBeGreaterThan(0);
    });

    it('never contains an em dash', () => {
        for (let seed = 0; seed < 10; seed++) {
            expect(pickEscalationReminderMessage(seed)).not.toContain('—');
        }
    });

    it('cycles deterministically through the message pool by seed', () => {
        const first = pickEscalationReminderMessage(0);
        const wrapped = pickEscalationReminderMessage(3); // pool has 3 messages, seed 3 wraps to index 0
        expect(wrapped).toBe(first);
    });
});
