import { ProfessionalServicesService } from './services.service';
import { agendaNow } from '@/shared/utils/agenda-clock';

describe('ProfessionalServicesService.deleteService: agendamento futuro usa o relógio de Brasília', () => {
    function makeService() {
        const findFirst = vi.fn().mockResolvedValue({ id: 's1', imageUrl: null });
        const count = vi.fn().mockResolvedValue(0);
        const update = vi.fn().mockResolvedValue({});
        const prisma = {
            service: { findFirst, update },
            appointment: { count },
        };
        const service = new ProfessionalServicesService(prisma as never, {} as never);
        return { service, count };
    }

    beforeEach(() => {
        // 18h UTC = 15h em Brasília: o instante real fica 3h à frente do relógio da agenda.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-09-25T18:00:00.000Z'));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('conta agendamentos futuros comparando com agendaNow, não com o instante real', async () => {
        const { service, count } = makeService();

        await service.deleteService('t1', 'p1', 's1');

        const where = count.mock.calls[0][0].where;
        expect(where.dateTime.gte).toEqual(agendaNow());
    });
});
