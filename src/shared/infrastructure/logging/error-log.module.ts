import { Global, Module } from '@nestjs/common';
import { ErrorLogWriter } from './error-log.writer';

@Global()
@Module({
    providers: [ErrorLogWriter],
    exports: [ErrorLogWriter],
})
export class ErrorLogModule {}
