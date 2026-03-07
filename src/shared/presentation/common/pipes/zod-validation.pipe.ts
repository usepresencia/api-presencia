import { PipeTransform, ArgumentMetadata, BadRequestException, Injectable } from '@nestjs/common';
import { z, ZodError } from 'zod';

/**
 * Pipe que valida body/query com schema Zod e retorna 400 com erros formatados.
 * Uso: @Body(new ZodValidationPipe(schema)) body: z.infer<typeof schema>
 * @module shared/presentation/common/pipes
 * @author Agendaflow <@agendaflow.com.br>
 */
@Injectable()
export class ZodValidationPipe implements PipeTransform {
    constructor(private readonly schema: z.ZodType) {}

    transform(value: unknown, _metadata: ArgumentMetadata): unknown {
        const result = this.schema.safeParse(value);
        if (result.success) {
            return result.data;
        }
        const err = result.error as ZodError;
        const formatted = err.flatten();
        throw new BadRequestException({
            message: 'Validation failed',
            errors: formatted.fieldErrors,
        });
    }
}
