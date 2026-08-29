import { BadRequestException, NotFoundException } from '@nestjs/common';
import { WhatsAppTemplatesController } from './whatsapp-templates.controller';
import type { MetaWhatsAppClient } from '../infrastructure/channels/whatsapp/meta-whatsapp.client';
import type { IWhatsAppConnectionRepository } from '../domain/whatsapp-connection.repository.interface';
import type { WhatsAppConnectionEntity } from '../domain/whatsapp-connection.types';

function makeConnection(
    overrides: Partial<WhatsAppConnectionEntity> = {},
): WhatsAppConnectionEntity {
    return {
        id: 'conn_1',
        tenantId: 'tenant_1',
        phoneNumberId: 'phone_1',
        whatsAppBusinessAccountId: 'waba_real_1',
        accessToken: 'tok_real',
        accessTokenExpiresAt: null,
        facebookUserId: null,
        connectionType: 'coex',
        phoneNumberMasked: null,
        displayName: null,
        isDefault: true,
        status: 'connected',
        provider: 'meta_cloud',
        detectedMode: 'coexistence',
        twoStepPin: null,
        healthBlockers: null,
        canReceive: true,
        canSendBusinessInitiated: true,
        lastHealthCheckAt: null,
        qualityRating: null,
        businessVerificationStatus: null,
        messagingLimitTier: null,
        conversationsUsedToday: null,
        usageCheckedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...overrides,
    } as WhatsAppConnectionEntity;
}

describe('WhatsAppTemplatesController', () => {
    let prisma: {
        whatsAppTemplate: {
            findMany: ReturnType<typeof vi.fn>;
            create: ReturnType<typeof vi.fn>;
            findUnique: ReturnType<typeof vi.fn>;
            delete: ReturnType<typeof vi.fn>;
        };
        whatsAppTemplateStatusLog: {
            findUnique: ReturnType<typeof vi.fn>;
            create: ReturnType<typeof vi.fn>;
            update: ReturnType<typeof vi.fn>;
        };
    };
    let metaClient: {
        getMessageTemplates: ReturnType<typeof vi.fn>;
        createMessageTemplate: ReturnType<typeof vi.fn>;
        deleteMessageTemplate: ReturnType<typeof vi.fn>;
        createUploadSession: ReturnType<typeof vi.fn>;
        uploadTemplateMedia: ReturnType<typeof vi.fn>;
    };
    let connectionRepo: { findDefaultByTenantId: ReturnType<typeof vi.fn> };
    let config: { get: ReturnType<typeof vi.fn> };
    let controller: WhatsAppTemplatesController;

    beforeEach(() => {
        prisma = {
            whatsAppTemplate: {
                findMany: vi.fn().mockResolvedValue([]),
                create: vi.fn(),
                findUnique: vi.fn(),
                delete: vi.fn().mockResolvedValue(undefined),
            },
            whatsAppTemplateStatusLog: {
                findUnique: vi.fn().mockResolvedValue(null),
                create: vi.fn().mockResolvedValue({ statusChangedAt: new Date('2026-01-01') }),
                update: vi.fn().mockResolvedValue({ statusChangedAt: new Date('2026-01-01') }),
            },
        };
        metaClient = {
            getMessageTemplates: vi.fn(),
            createMessageTemplate: vi.fn(),
            deleteMessageTemplate: vi.fn(),
            createUploadSession: vi.fn(),
            uploadTemplateMedia: vi.fn(),
        };
        connectionRepo = { findDefaultByTenantId: vi.fn().mockResolvedValue(makeConnection()) };
        config = { get: vi.fn().mockReturnValue('sys_tok') };
        controller = new WhatsAppTemplatesController(
            prisma as any,
            metaClient as unknown as MetaWhatsAppClient,
            config as any,
            connectionRepo as unknown as IWhatsAppConnectionRepository,
        );
    });

    describe('listTemplates', () => {
        it('sandbox: lista da tabela local, sem chamar a Meta', async () => {
            prisma.whatsAppTemplate.findMany.mockResolvedValue([
                {
                    id: 'row_1',
                    name: 'hello',
                    language: 'pt_BR',
                    wabaId: 'x',
                    category: 'UTILITY',
                    bodyText: null,
                    createdAt: new Date(),
                    updatedAt: new Date(),
                },
            ]);

            const result = await controller.listTemplates({ tenantId: 't1', isSandbox: true });

            expect(result).toHaveLength(1);
            expect(metaClient.getMessageTemplates).not.toHaveBeenCalled();
        });

        it('real: chama a Meta com o waba/token da conexão default e mapeia id=name', async () => {
            metaClient.getMessageTemplates.mockResolvedValue([
                {
                    id: 'meta_1',
                    name: 'hello_world',
                    status: 'APPROVED',
                    category: 'UTILITY',
                    language: 'pt_BR',
                },
            ]);

            const result = await controller.listTemplates({ tenantId: 't1', isSandbox: false });

            expect(metaClient.getMessageTemplates).toHaveBeenCalledWith('waba_real_1', 'tok_real');
            expect(result).toEqual([
                {
                    id: 'hello_world',
                    name: 'hello_world',
                    language: 'pt_BR',
                    category: 'UTILITY',
                    bodyText: null,
                    headerFormat: null,
                    headerText: null,
                    headerMediaHandle: null,
                    footerText: null,
                    buttons: [],
                    status: 'APPROVED',
                    updatedAt: new Date('2026-01-01').toISOString(),
                },
            ]);
        });

        it('real: devolve lista vazia sem conexão, sem lançar', async () => {
            connectionRepo.findDefaultByTenantId.mockResolvedValue(null);

            const result = await controller.listTemplates({ tenantId: 't1', isSandbox: false });

            expect(result).toEqual([]);
            expect(metaClient.getMessageTemplates).not.toHaveBeenCalled();
        });

        it('real: grava um novo log de status na primeira vez que vê o template', async () => {
            metaClient.getMessageTemplates.mockResolvedValue([
                {
                    id: '1',
                    name: 'hello',
                    status: 'PENDING',
                    category: 'UTILITY',
                    language: 'pt_BR',
                },
            ]);

            await controller.listTemplates({ tenantId: 't1', isSandbox: false });

            expect(prisma.whatsAppTemplateStatusLog.create).toHaveBeenCalledWith({
                data: {
                    wabaId: 'waba_real_1',
                    name: 'hello',
                    language: 'pt_BR',
                    status: 'PENDING',
                },
            });
            expect(prisma.whatsAppTemplateStatusLog.update).not.toHaveBeenCalled();
        });

        it('real: atualiza o log quando o status mudou desde a última consulta', async () => {
            prisma.whatsAppTemplateStatusLog.findUnique.mockResolvedValue({
                id: 'log_1',
                status: 'PENDING',
                statusChangedAt: new Date('2026-01-01'),
            });
            metaClient.getMessageTemplates.mockResolvedValue([
                {
                    id: '1',
                    name: 'hello',
                    status: 'APPROVED',
                    category: 'UTILITY',
                    language: 'pt_BR',
                },
            ]);

            await controller.listTemplates({ tenantId: 't1', isSandbox: false });

            expect(prisma.whatsAppTemplateStatusLog.update).toHaveBeenCalledWith({
                where: { id: 'log_1' },
                data: { status: 'APPROVED', statusChangedAt: expect.any(Date) },
            });
            expect(prisma.whatsAppTemplateStatusLog.create).not.toHaveBeenCalled();
        });

        it('real: não atualiza o log quando o status é o mesmo da última consulta', async () => {
            const unchangedAt = new Date('2026-01-01');
            prisma.whatsAppTemplateStatusLog.findUnique.mockResolvedValue({
                id: 'log_1',
                status: 'APPROVED',
                statusChangedAt: unchangedAt,
            });
            metaClient.getMessageTemplates.mockResolvedValue([
                {
                    id: '1',
                    name: 'hello',
                    status: 'APPROVED',
                    category: 'UTILITY',
                    language: 'pt_BR',
                },
            ]);

            const result = await controller.listTemplates({ tenantId: 't1', isSandbox: false });

            expect(prisma.whatsAppTemplateStatusLog.update).not.toHaveBeenCalled();
            expect(prisma.whatsAppTemplateStatusLog.create).not.toHaveBeenCalled();
            expect((result[0] as { updatedAt: string }).updatedAt).toBe(unchangedAt.toISOString());
        });
    });

    describe('createTemplate', () => {
        const dto = {
            name: 'hello_world',
            language: 'pt_BR',
            category: 'UTILITY' as const,
            waba_id: 'ignored_for_real',
            bodyText: 'Olá!',
        };

        it('real: cria via Meta usando o waba da conexão, ignora waba_id do body', async () => {
            metaClient.createMessageTemplate.mockResolvedValue({
                ok: true,
                id: 'tpl_1',
                status: 'PENDING',
                category: 'UTILITY',
            });

            const result = await controller.createTemplate(
                { tenantId: 't1', isSandbox: false },
                dto,
            );

            expect(metaClient.createMessageTemplate).toHaveBeenCalledWith(
                'waba_real_1',
                'tok_real',
                {
                    name: 'hello_world',
                    language: 'pt_BR',
                    category: 'UTILITY',
                    bodyText: 'Olá!',
                },
            );
            expect(result.status).toBe('PENDING');
        });

        it('real: propaga error_user_msg da Meta como BadRequestException', async () => {
            metaClient.createMessageTemplate.mockResolvedValue({
                ok: false,
                errorMessage: 'Invalid parameter',
                errorUserMsg: 'Linguagem promocional não permitida.',
            });

            await expect(
                controller.createTemplate({ tenantId: 't1', isSandbox: false }, dto),
            ).rejects.toThrow(BadRequestException);
        });

        it('real: sem conexão lança BadRequestException sem chamar a Meta', async () => {
            connectionRepo.findDefaultByTenantId.mockResolvedValue(null);

            await expect(
                controller.createTemplate({ tenantId: 't1', isSandbox: false }, dto),
            ).rejects.toThrow(BadRequestException);
            expect(metaClient.createMessageTemplate).not.toHaveBeenCalled();
        });
    });

    describe('removeTemplate', () => {
        it('sandbox: 404 quando o template não existe na tabela local', async () => {
            prisma.whatsAppTemplate.findUnique.mockResolvedValue(null);

            await expect(
                controller.removeTemplate({ tenantId: 't1', isSandbox: true }, 'row_x'),
            ).rejects.toThrow(NotFoundException);
        });

        it('real: usa o id recebido como name no delete da Meta', async () => {
            metaClient.deleteMessageTemplate.mockResolvedValue(true);

            await controller.removeTemplate({ tenantId: 't1', isSandbox: false }, 'hello_world');

            expect(metaClient.deleteMessageTemplate).toHaveBeenCalledWith(
                'waba_real_1',
                'tok_real',
                'hello_world',
            );
        });

        it('real: falha na Meta vira BadRequestException', async () => {
            metaClient.deleteMessageTemplate.mockResolvedValue(false);

            await expect(
                controller.removeTemplate({ tenantId: 't1', isSandbox: false }, 'hello_world'),
            ).rejects.toThrow(BadRequestException);
        });
    });

    describe('uploadMedia', () => {
        it('sandbox: devolve um handle fabricado sem chamar a Meta', async () => {
            const file = {
                mimetype: 'image/jpeg',
                size: 1024,
                buffer: Buffer.from('fake'),
                originalname: 'foto.jpg',
            } as Express.Multer.File;

            const result = await controller.uploadMedia({ tenantId: 't1', isSandbox: true }, file);

            expect(result.handle).toMatch(/^sandbox-media-/);
            expect(metaClient.createUploadSession).not.toHaveBeenCalled();
        });

        it('caminho real: encadeia createUploadSession e uploadTemplateMedia', async () => {
            metaClient.createUploadSession.mockResolvedValue('upload:abc');
            metaClient.uploadTemplateMedia.mockResolvedValue('handle_x');
            const file = {
                mimetype: 'image/jpeg',
                size: 1024,
                buffer: Buffer.from('fake'),
                originalname: 'foto.jpg',
            } as Express.Multer.File;

            const result = await controller.uploadMedia({ tenantId: 't1', isSandbox: false }, file);

            expect(result.handle).toBe('handle_x');
            expect(metaClient.createUploadSession).toHaveBeenCalledWith(
                'sys_tok',
                'tok_real',
                'foto.jpg',
                1024,
                'image/jpeg',
            );
            expect(metaClient.uploadTemplateMedia).toHaveBeenCalledWith(
                'upload:abc',
                'tok_real',
                file.buffer,
                'image/jpeg',
            );
        });

        it('rejeita mimetype não suportado', async () => {
            const file = {
                mimetype: 'application/zip',
                size: 1024,
                buffer: Buffer.from('fake'),
                originalname: 'arquivo.zip',
            } as Express.Multer.File;

            await expect(
                controller.uploadMedia({ tenantId: 't1', isSandbox: true }, file),
            ).rejects.toThrow(BadRequestException);
        });

        it('rejeita arquivo maior que o limite do tipo (imagem > 5MB)', async () => {
            const file = {
                mimetype: 'image/jpeg',
                size: 6 * 1024 * 1024,
                buffer: Buffer.from('fake'),
                originalname: 'foto.jpg',
            } as Express.Multer.File;

            await expect(
                controller.uploadMedia({ tenantId: 't1', isSandbox: true }, file),
            ).rejects.toThrow(BadRequestException);
        });
    });

    describe('createTemplate — limite de botões', () => {
        it('rejeita mais de 10 botões no total', async () => {
            const buttons = Array.from({ length: 11 }, (_, i) => ({
                type: 'QUICK_REPLY' as const,
                text: `opção ${i}`,
            }));

            await expect(
                controller.createTemplate({ tenantId: 't1', isSandbox: true }, {
                    name: 'x',
                    language: 'pt_BR',
                    waba_id: '123',
                    buttons,
                } as never),
            ).rejects.toThrow(BadRequestException);
        });

        it('rejeita mais de 2 botões URL', async () => {
            const buttons = [
                { type: 'URL' as const, text: 'a', url: 'https://a.com' },
                { type: 'URL' as const, text: 'b', url: 'https://b.com' },
                { type: 'URL' as const, text: 'c', url: 'https://c.com' },
            ];

            await expect(
                controller.createTemplate({ tenantId: 't1', isSandbox: true }, {
                    name: 'x',
                    language: 'pt_BR',
                    waba_id: '123',
                    buttons,
                } as never),
            ).rejects.toThrow(BadRequestException);
        });
    });
});
