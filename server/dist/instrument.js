
!function(){try{var e="undefined"!=typeof window?window:"undefined"!=typeof global?global:"undefined"!=typeof globalThis?globalThis:"undefined"!=typeof self?self:{},n=(new e.Error).stack;n&&(e._sentryDebugIds=e._sentryDebugIds||{},e._sentryDebugIds[n]="762ffcd2-f86d-5961-adb5-08f1e23db42f")}catch(e){}}();
import * as Sentry from '@sentry/node';
import servicesDB from './db/services.js';
import serverInfo from './serverInfo.json' with { type: 'json' };
import logger from './logger.js';
const inDevMode = process.env.MODE === 'dev' || process.env.ENV === 'local';
// Sentry is opt-in: with no SENTRY_DSN in the environment the SDK is never initialized.
export const initSentry = () => {
    const dsn = process.env.SENTRY_DSN;
    if (!dsn) {
        logger.debug('SENTRY_DSN not set, Sentry stays disabled');
        return;
    }
    logger.debug('Initializing sentry...');
    Sentry.init({
        dsn,
        // Preserve the restrictive data collection used before Sentry 11.
        dataCollection: {
            userInfo: false,
            cookies: false,
            httpHeaders: {
                request: { deny: ['forwarded', '-ip', 'remote-', 'via', '-user'] },
                response: { deny: ['forwarded', '-ip', 'remote-', 'via', '-user'] },
            },
            httpBodies: [],
            urlQueryParams: { deny: ['forwarded', '-ip', 'remote-', 'via', '-user'] },
            genAI: { inputs: false, outputs: false },
            databaseQueryData: false,
            queues: false,
            graphQL: { document: false, variables: false },
            frameContextLines: 7,
        },
        traceLifecycle: 'static',
        tracesSampleRate: 1.0,
        initialScope: {
            tags: {
                ...serverInfo,
                environment: inDevMode ? 'development' : 'production',
            }
        },
    });
};
await servicesDB.read();
// if (!inDevMode && servicesDB.data.sentryLogging.enabled) {
if (servicesDB.data.sentryLogging.enabled) {
    initSentry();
}
//# sourceMappingURL=instrument.js.map
//# debugId=762ffcd2-f86d-5961-adb5-08f1e23db42f
