import type { VercelRequest, VercelResponse } from '@vercel/node';

export type Request = VercelRequest;
export type Response = VercelResponse;

export type OptionalQuery = Partial<Record<string, undefined | string | string[]>>;
