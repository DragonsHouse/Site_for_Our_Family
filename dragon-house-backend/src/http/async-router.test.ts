import express from 'express';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppLogger } from '../logging/logger.js';
import { createAsyncRouter, createHttpErrorHandler } from './async-router.js';

const servers: Array<ReturnType<express.Express['listen']>> = [];

async function start(handler: (request: express.Request, response: express.Response) => Promise<unknown>) {
  const app = express();
  const router = createAsyncRouter();
  router.get('/failure', handler);
  app.use(router);
  app.use(createHttpErrorHandler(new AppLogger({ logLevel: 'silent', logFormat: 'json', nodeEnv: 'test' })));
  const server = app.listen(0);
  servers.push(server);
  const address = server.address() as AddressInfo;
  return `http://127.0.0.1:${address.port}/failure`;
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
});

describe('Express async error forwarding', () => {
  it.each(['repository', 'database'] as const)('returns a safe error for rejected %s operations', async (source) => {
    const secretDetail = `${source} failure SELECT * FROM users password=never-return-this`;
    const url = await start(async () => {
      throw new Error(secretDetail);
    });

    const response = await fetch(url);
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).toBe('{"error":"internal_error"}');
    expect(body).not.toContain(secretDetail);
  });

  it('preserves safe client error statuses and handles simultaneous rejected requests', async () => {
    const logger = new AppLogger({ logLevel: 'silent', logFormat: 'json', nodeEnv: 'test' });
    const errorSpy = vi.spyOn(logger, 'error');
    const app = express();
    const router = createAsyncRouter();
    router.get('/bad/:id', async (request) => {
      if (!/^\d+$/u.test(request.params.id)) throw Object.assign(new Error('invalid parameter'), { statusCode: 400 });
      throw new Error('repository unavailable');
    });
    app.use(router);
    app.use(createHttpErrorHandler(logger));
    const server = app.listen(0);
    servers.push(server);
    const address = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${address.port}/bad`;

    const [badInput, failedA, failedB] = await Promise.all([
      fetch(`${base}/abc`),
      fetch(`${base}/1`),
      fetch(`${base}/2`),
    ]);
    expect(badInput.status).toBe(400);
    expect(await badInput.json()).toEqual({ error: 'request_failed' });
    expect(failedA.status).toBe(500);
    expect(failedB.status).toBe(500);
    expect(errorSpy).toHaveBeenCalledTimes(3);
    expect(errorSpy.mock.calls.map(([event]) => event)).toEqual(['http_request_failed', 'http_request_failed', 'http_request_failed']);
  });

  it('forwards rejected async router middleware as well as route handlers', async () => {
    const app = express();
    const router = createAsyncRouter();
    router.use(async () => {
      throw new Error('auth repository rejected with private database detail');
    });
    router.get('/after-middleware', (_request, response) => response.json({ ok: true }));
    app.use(router);
    app.use(createHttpErrorHandler(new AppLogger({ logLevel: 'silent', logFormat: 'json', nodeEnv: 'test' })));
    const server = app.listen(0);
    servers.push(server);
    const address = server.address() as AddressInfo;

    const response = await fetch(`http://127.0.0.1:${address.port}/after-middleware`);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'internal_error' });
  });

  it('delegates errors after headers have been sent without attempting a second response', () => {
    const logger = new AppLogger({ logLevel: 'silent', logFormat: 'json', nodeEnv: 'test' });
    const handler = createHttpErrorHandler(logger);
    const error = new Error('response already started');
    const next = vi.fn();
    const response = { headersSent: true, status: vi.fn(), json: vi.fn() };

    handler(error, { method: 'GET', path: '/stream' } as never, response as never, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(response.status).not.toHaveBeenCalled();
    expect(response.json).not.toHaveBeenCalled();
  });
});

describe('Express async router edge cases', () => {
  const silentLogger = () => new AppLogger({ logLevel: 'silent', logFormat: 'json', nodeEnv: 'test' });

  async function serve(configure: (router: ReturnType<typeof createAsyncRouter>) => void) {
    const app = express();
    const router = createAsyncRouter();
    configure(router);
    app.use(router);
    app.use(createHttpErrorHandler(silentLogger()));
    const server = app.listen(0);
    servers.push(server);
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  it('forwards a synchronous throw from a handler to the error handler', async () => {
    const base = await serve((router) => {
      router.get('/sync', () => {
        throw new Error('sync failure with private detail');
      });
    });

    const response = await fetch(`${base}/sync`);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'internal_error' });
  });

  it('wraps every handler in an array and stops the chain at the first rejection', async () => {
    const secondHandler = vi.fn((_request: express.Request, response: express.Response) => response.json({ ok: true }));
    const base = await serve((router) => {
      router.get(
        '/chain',
        [
          async () => {
            throw Object.assign(new Error('first failed'), { status: 403 });
          },
          secondHandler,
        ],
      );
    });

    const response = await fetch(`${base}/chain`);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'request_failed' });
    expect(secondHandler).not.toHaveBeenCalled();
  });

  it('keeps four-argument error middleware working and forwards its own rejection', async () => {
    const reached = vi.fn();
    const base = await serve((router) => {
      router.get('/boom', async () => {
        throw new Error('original failure');
      });
      router.use(async (error: unknown, _request: express.Request, _response: express.Response, next: express.NextFunction) => {
        reached((error as Error).message);
        next(new Error('error middleware rejected'));
      });
    });

    const response = await fetch(`${base}/boom`);

    expect(reached).toHaveBeenCalledWith('original failure');
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'internal_error' });
  });

  it('does not wrap a handler that is already wrapped', () => {
    const first = createAsyncRouter();
    first.get('/once', async () => undefined);
    const wrapped = (first as unknown as { stack: Array<{ route: { stack: Array<{ handle: unknown }> } }> }).stack[0]!.route.stack[0]!.handle;

    const second = createAsyncRouter();
    second.get('/twice', wrapped as express.RequestHandler);
    const rewrapped = (second as unknown as { stack: Array<{ route: { stack: Array<{ handle: unknown }> } }> }).stack[0]!.route.stack[0]!.handle;

    expect(rewrapped).toBe(wrapped);
  });

  it('lets successful synchronous and asynchronous handlers respond normally', async () => {
    const base = await serve((router) => {
      router.get('/sync-ok', (_request, response) => {
        response.json({ mode: 'sync' });
      });
      router.get('/async-ok', async (_request, response) => {
        await Promise.resolve();
        response.json({ mode: 'async' });
      });
    });

    expect(await (await fetch(`${base}/sync-ok`)).json()).toEqual({ mode: 'sync' });
    expect(await (await fetch(`${base}/async-ok`)).json()).toEqual({ mode: 'async' });
  });
});
