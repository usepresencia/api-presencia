import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface CloudinaryUploadResult {
    secure_url: string;
}

const cloudinary = require('cloudinary').v2 as {
    config: (opts: { cloud_name: string; api_key: string; api_secret: string }) => void;
    uploader: {
        destroy: (
            publicId: string,
            opts?: { resource_type?: string },
        ) => Promise<{ result: string }>;
        upload_stream: (
            opts: { resource_type: string; folder?: string },
            callback: (
                error: Error | undefined,
                result: CloudinaryUploadResult | undefined,
            ) => void,
        ) => { end: (buffer: Buffer) => void };
    };
};

/**
 * Extrai o public_id de uma URL do Cloudinary.
 * Ex.: https://res.cloudinary.com/cloud_name/image/upload/v1647610701/rsorl4rtziefw46fllvh.png -> rsorl4rtziefw46fllvh
 * URLs com pasta: .../upload/v123/folder/name.png -> folder/name
 */
function getPublicIdFromCloudinaryUrl(url: string): string | null {
    try {
        if (!url || !url.includes('res.cloudinary.com')) return null;
        const match = url.match(/\/image\/upload\/(?:v\d+\/)?(.+)$/);
        if (!match) return null;
        const pathWithExt = match[1];
        return pathWithExt.replace(/\.[^.]+$/, '');
    } catch {
        return null;
    }
}

@Injectable()
export class CloudinaryMediaService {
    private readonly logger = new Logger(CloudinaryMediaService.name);
    private configured = false;

    constructor(private readonly config: ConfigService) {
        const cloudName = this.config.get<string>('CLOUDINARY_CLOUD_NAME');
        const apiKey = this.config.get<string>('CLOUDINARY_API_KEY');
        const apiSecret = this.config.get<string>('CLOUDINARY_API_SECRET');
        if (cloudName && apiKey && apiSecret) {
            cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret });
            this.configured = true;
        } else {
            this.logger.warn(
                'Cloudinary não configurado (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET). Delete de mídia será ignorado.',
            );
        }
    }

    /**
     * Deleta no Cloudinary o recurso correspondente à URL (ex.: foto de perfil ou serviço antiga).
     * Se a URL não for do Cloudinary ou a configuração estiver ausente, não faz nada.
     * Em erro de API, apenas registra o log e não propaga a exceção.
     */
    async deleteByUrl(url: string | null | undefined): Promise<void> {
        if (!url?.trim()) return;
        if (!this.configured) return;

        const publicId = getPublicIdFromCloudinaryUrl(url);
        if (!publicId) return;

        try {
            const result = await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
            if (result.result === 'not found') {
                this.logger.debug(`Cloudinary: recurso já não existe (public_id=${publicId})`);
            } else {
                this.logger.debug(`Cloudinary: recurso removido (public_id=${publicId})`);
            }
        } catch (err) {
            this.logger.warn(
                `Falha ao deletar mídia no Cloudinary (public_id=${publicId}): ${err instanceof Error ? err.message : String(err)}`,
            );
        }
    }

    /**
     * Sobe um buffer de bytes pro Cloudinary e retorna a URL pública resultante.
     * `resourceType: 'video'` é o valor que o Cloudinary usa também pra áudio
     * (não existe um resource_type 'audio' dedicado na API deles).
     * Retorna null se o Cloudinary não estiver configurado ou o upload falhar.
     */
    async uploadBuffer(
        buffer: Buffer,
        options: { resourceType: 'image' | 'video'; folder?: string },
    ): Promise<string | null> {
        if (!this.configured) return null;

        // Deadline próprio: se o callback do upload_stream nunca disparar (rede
        // travada, etc.), a Promise original nunca resolveria e quem chamou
        // ficaria pendurado indefinidamente.
        const upload = new Promise<string | null>(resolve => {
            const stream = cloudinary.uploader.upload_stream(
                { resource_type: options.resourceType, folder: options.folder },
                (error, result) => {
                    if (error || !result) {
                        this.logger.warn(
                            `Falha ao subir mídia pro Cloudinary: ${error instanceof Error ? error.message : String(error)}`,
                        );
                        resolve(null);
                        return;
                    }
                    resolve(result.secure_url);
                },
            );
            stream.end(buffer);
        });

        const timeout = new Promise<null>(resolve => {
            setTimeout(() => {
                this.logger.warn('Timeout ao subir mídia pro Cloudinary (20s).');
                resolve(null);
            }, 20_000);
        });

        return Promise.race([upload, timeout]);
    }
}
