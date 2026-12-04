import { Router, type ErrorRequestHandler, type RequestHandler } from 'express';
import type { AppLogger } from '../logging/logger.js';

type RouterMethod = 'get' | 'post' | 'put' | 'patch' | 'delete' | 'options' | 'head' | 'all' | 'use';

/** Express 4 does not forward rejected promises from handlers to error middleware. */
export function createAsyncRouter(): Router {
  const router = Router();
  const methods = router as unknown as Record<RouterMethod, (...args: unknown[]) => Router>;
  for (const method of ['get', 'post', 'put', 'patch', 'delete', 'options', 'head', 'all', 'use'] as const) {
    const original = methods[method].bind(router);
    methods[method] = (...args: unknown[]) => {
      if (method === 'use') return original(...args.map(wrapHandlerCollection));
      const [path, ...handlers] = args;
      return original(path, ...handlers.map(wrapHandlerCollection));
    };
  }
  return router;
}

export function createHttpErrorHandler(logger: AppLogger): ErrorRequestHandler {
  return (error: unknown, request, response, next) => {
    if (response.headersSent) {
      next(error);
      return;
    }

    const status = getHttpStatus(error);
    logger.error('http_request_failed', {
      method: request.method,
      path: request.path,
      status,
      errorType: error instanceof Error ? error.name : 'UnknownError',
    });
    response.status(status).json({ error: status >= 500 ? 'internal_error' : 'request_failed' });
  };
}

function wrapHandlerCollection(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(wrapHandlerCollection);
  if (typeof value !== 'function') return value;
  const handler = value as RequestHandler;
  if ((handler as unknown as { __asyncErrorForwarder?: boolean }).__asyncErrorForwarder) return handler;

  const invoke = (receiver: unknown, args: unknown[], nextIndex: number) => {
    const next = args[nextIndex];
    if (typeof next !== 'function') return Reflect.apply(handler, receiver, args);
    return Promise.resolve()
      .then(() => Reflect.apply(handler, receiver, args))
      .catch((error: unknown) => (next as (error?: unknown) => void)(error));
  };
  const wrapped = handler.length === 4
    ? function (this: unknown, error: unknown, request: unknown, response: unknown, next: unknown) {
        return invoke(this, [error, request, response, next], 3);
      }
    : function (this: unknown, request: unknown, response: unknown, next: unknown) {
        return invoke(this, [request, response, next], 2);
      };
  Object.defineProperty(wrapped, '__asyncErrorForwarder', { value: true });
  return wrapped;
}

function getHttpStatus(error: unknown): number {
  if (!error || typeof error !== 'object') return 500;
  const candidate = error as { status?: unknown; statusCode?: unknown; httpStatus?: unknown };
  const status = typeof candidate.statusCode === 'number'
    ? candidate.statusCode
    : typeof candidate.httpStatus === 'number'
      ? candidate.httpStatus
      : candidate.status;
  return typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599 ? status : 500;
}
