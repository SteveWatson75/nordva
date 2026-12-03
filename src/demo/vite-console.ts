import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import {
  ConsoleError,
  consoleActionSchema,
  createCampaignConsole,
} from './campaign-console.js';

function write(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(body));
}

async function bodyOf(request: IncomingMessage) {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    if (size > 4096)
      throw new ConsoleError('Campaign request exceeds the demo size limit.');
    chunks.push(bytes);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw new ConsoleError('Campaign request must be valid JSON.');
  }
}

export function demoCampaignConsole(): Plugin {
  return {
    name: 'nordva-local-campaign-console',
    configureServer(server) {
      let app: ReturnType<typeof createCampaignConsole> | undefined;
      server.httpServer?.once(
        'close',
        () => void app?.close().catch(() => undefined),
      );
      server.middlewares.use(
        '/api/demo/campaigns',
        async (request, response) => {
          const { host, origin } = request.headers;
          const isLocal = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(
            request.socket.remoteAddress ?? '',
          );
          if (
            !isLocal ||
            !host ||
            !/^(?:127\.0\.0\.1|localhost):\d{1,5}$/.test(host) ||
            origin !== `http://${host}` ||
            request.method !== 'POST' ||
            request.headers['content-type'] !== 'application/json'
          ) {
            write(response, 403, {
              error:
                'Campaign controls are available only in the same-origin local demo.',
            });
            return;
          }

          const databaseUrl = process.env.DATABASE_URL;
          if (!databaseUrl) {
            write(response, 503, {
              error:
                'Set DATABASE_URL and run the migrations to use campaign controls.',
            });
            return;
          }
          try {
            const parsed = consoleActionSchema.safeParse(await bodyOf(request));
            if (!parsed.success)
              throw new ConsoleError(
                'Invalid campaign request. Select a SKU or reload the dashboard.',
              );
            app ??= createCampaignConsole(databaseUrl);
            write(response, 200, await app.dispatch(parsed.data));
          } catch (error) {
            if (error instanceof ConsoleError)
              write(response, 409, { error: error.message });
            else
              write(response, 503, {
                error:
                  'The campaign console is unavailable. Check the local database and migrations.',
              });
          }
        },
      );
    },
  };
}
