import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
    test: {
        globals: true,
        environment: 'node',
        include: ['src/**/*.spec.ts'],
        coverage: {
            provider: 'v8',
            include: ['src/presencia/**/*.ts'],
            exclude: [
                'src/presencia/**/*.spec.ts',
                'src/presencia/**/*.module.ts',
                'src/presencia/**/*.types.ts',
                'src/presencia/**/*.interface.ts',
                'src/presencia/**/*.enum.ts',
                'src/presencia/**/dto/**',
                'src/presencia/infrastructure/persistence/**',
                'src/presencia/presentation/**',
                'src/presencia/infrastructure/ai/**',
                'src/presencia/infrastructure/channels/**',
            ],
            thresholds: {
                statements: 80,
                branches: 75,
                functions: 80,
                lines: 80,
            },
        },
    },
    resolve: {
        alias: {
            '@': resolve(__dirname, 'src'),
        },
    },
});
