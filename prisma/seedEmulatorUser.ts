import 'dotenv/config';
import {
    firebaseAuth,
    initializeFirebase,
} from '../src/shared/infrastructure/auth/firebase.config';

// Mesmo firebaseUid do owner criado em prisma/clientSeed.ts — precisa existir também
// no Firebase Auth Emulator pra ser possível logar de verdade (email+senha) no
// web-presencia localmente, batendo com o registro já seedado no Postgres.
const DEV_UID = 'GMWbs28tGsR7KAfIOBWhk5ZAlHq1';
const DEV_EMAIL = 'suporte@presencia.com.br';
const DEV_PASSWORD = 'dev123456';

const PEM_BEGIN = '-----BEGIN PRIVATE KEY-----';
const PEM_END = '-----END PRIVATE KEY-----';

/** Mesma normalização de firebase-init.service.ts — duplicada aqui porque esse
 * script roda fora do contexto do Nest/ConfigService. */
function normalizePrivateKeyPem(raw: string): string {
    const key = raw.replace(/\\n/g, '\n').trim();
    if (key.includes('\n')) return key;

    const beginIdx = key.indexOf(PEM_BEGIN);
    const endIdx = key.indexOf(PEM_END);
    if (beginIdx === -1 || endIdx === -1) return key;

    const body = key.slice(beginIdx + PEM_BEGIN.length, endIdx).replace(/\s/g, '');
    const lines = body.match(/.{1,64}/g) ?? [];
    return `${PEM_BEGIN}\n${lines.join('\n')}\n${PEM_END}\n`;
}

async function main(): Promise<void> {
    if (!process.env.FIREBASE_AUTH_EMULATOR_HOST) {
        console.error(
            'FIREBASE_AUTH_EMULATOR_HOST não setado. Esse script só deve rodar contra o emulador ' +
                '(dentro do container "api" do docker-compose, ou com essa env var setada manualmente) ' +
                '— nunca contra o Firebase real.',
        );
        process.exit(1);
    }

    const projectId = process.env.FIREBASE_PROJECT_ID;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    const rawPrivateKey = process.env.FIREBASE_PRIVATE_KEY;
    if (!projectId || !clientEmail || !rawPrivateKey) {
        console.error(
            'FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL e FIREBASE_PRIVATE_KEY são obrigatórios.',
        );
        process.exit(1);
    }

    initializeFirebase({
        projectId,
        clientEmail,
        privateKey: normalizePrivateKeyPem(rawPrivateKey),
    });
    const auth = firebaseAuth();

    try {
        await auth.getUser(DEV_UID);
        console.log(`✅ Usuário ${DEV_EMAIL} já existe no emulador.`);
    } catch {
        await auth.createUser({
            uid: DEV_UID,
            email: DEV_EMAIL,
            password: DEV_PASSWORD,
            emailVerified: true,
        });
        console.log(`✅ Usuário criado no emulador: ${DEV_EMAIL} / senha: ${DEV_PASSWORD}`);
    }
}

main().catch(e => {
    console.error('❌ Falha ao seedar usuário no emulador:', e);
    process.exit(1);
});
