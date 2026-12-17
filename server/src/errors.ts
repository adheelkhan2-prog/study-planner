// One error shape for every failure: { error: { code, message, fields? } } with a matching status.
import type { NextFunction, Request, Response } from 'express';

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export const badRequest = (fields: Record<string, string>, message = 'Some fields are not valid') => new HttpError(400, 'validation_failed', message, fields);
export const notFound = (what = 'Not found') => new HttpError(404, 'not_found', what);

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, ...(err.fields ? { fields: err.fields } : {}) } });
    return;
  }
  // Body too large / bad JSON from express.json()
  const e = err as { type?: string; status?: number };
  if (e?.type === 'entity.too.large') return void res.status(413).json({ error: { code: 'too_large', message: 'Request body is too large' } });
  if (e?.type === 'entity.parse.failed') return void res.status(400).json({ error: { code: 'bad_json', message: 'Request body is not valid JSON' } });
  console.error(err);
  res.status(500).json({ error: { code: 'server_error', message: 'Something went wrong on the server' } });
}
