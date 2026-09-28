import 'reflect-metadata';
import { SCHEDULE_CRON_OPTIONS } from '@nestjs/schedule/dist/schedule.constants';
import { AGENDA_TIME_ZONE } from '@/shared/utils/agenda-clock';
import { WhatsAppHealthSnapshotCronService } from './presencia/application/whatsapp-health-snapshot.cron';
import { StateCleanupCronService } from './presencia/application/proactive/state-cleanup.cron';
import { ReengageScannerService } from './presencia/application/proactive/reengage-scanner.service';
import { GoogleCalendarWatchRenewalService } from './integrations/google/google-calendar-watch-renewal.service';

/**
 * Todo @Cron de horario fixo precisa declarar timeZone: AGENDA_TIME_ZONE, senao
 * roda no fuso do container (UTC em producao) em vez do fuso de Brasilia.
 */
describe('crons de horario fixo usam o fuso de Brasilia', () => {
    const cases: Array<[string, () => void]> = [
        ['WhatsAppHealthSnapshotCronService.run', WhatsAppHealthSnapshotCronService.prototype.run],
        ['StateCleanupCronService.runCleanup', StateCleanupCronService.prototype.runCleanup],
        [
            'ReengageScannerService.scanForReengage',
            ReengageScannerService.prototype.scanForReengage,
        ],
        [
            'GoogleCalendarWatchRenewalService.renewExpiringWatches',
            GoogleCalendarWatchRenewalService.prototype.renewExpiringWatches,
        ],
    ];

    it.each(cases)('%s declara timeZone America/Sao_Paulo', (_label, fn) => {
        const options = Reflect.getMetadata(SCHEDULE_CRON_OPTIONS, fn as object) as
            | { timeZone?: string }
            | undefined;

        expect(options?.timeZone).toBe(AGENDA_TIME_ZONE);
    });
});
