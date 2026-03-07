import 'dotenv/config';
import * as admin from 'firebase-admin';

async function verify() {
    console.log('--- Verifying Firebase Configuration ---');
    console.log(`Project ID from env: ${process.env.FIREBASE_PROJECT_ID}`);
    console.log(`Client Email from env: ${process.env.FIREBASE_CLIENT_EMAIL}`);

    const rawKey = process.env.FIREBASE_PRIVATE_KEY;
    console.log(`Raw Key length: ${rawKey?.length}`);

    if (!rawKey) {
        console.error('ERROR: No private key found!');
        return;
    }

    const privateKey = rawKey.replace(/\\n/g, '\n');
    console.log(`Processed Key length: ${privateKey.length}`);
    console.log('Key start:', privateKey.substring(0, 30));
    console.log('Key end:', privateKey.substring(privateKey.length - 30));

    const serviceAccount = {
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: privateKey,
    };

    try {
        if (!admin.apps.length) {
            admin.initializeApp({
                credential: admin.credential.cert(serviceAccount),
            });
        }

        console.log(' Attempting to list users...');
        const listUsersResult = await admin.auth().listUsers(1);
        console.log(' SUCCESS: Connected to Firebase!');
        console.log(` Found ${listUsersResult.users.length} users in the list.`);
        if (listUsersResult.users.length > 0) {
            console.log(' Sample user UID:', listUsersResult.users[0].uid);
        }
    } catch (error: any) {
        console.error(' FATAL ERROR:', error.message);
        console.error('Full Error:', error);
    }
}

void verify();
