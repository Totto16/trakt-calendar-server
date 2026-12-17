// api/v2/auth/start.ts
import type { Request, Response } from '@helper/platform/node';
import { prisma, type AuthState } from '@helper/platform/db';

import { createCodeVerifier, getCodeChallenge, getConnectUserUrl } from '../../../src/services/trakt';
import { initializeGlobals } from '../../../src/utils/globals';

export default async function handler(_req: Request, res: Response): Promise<Response> {
	try {
		if (!process.env.HOSTNAME) {
			throw new Error('Missing HOSTNAME');
		}

		initializeGlobals();

		const code_verifier = createCodeVerifier();
		const code_challenge = await getCodeChallenge(code_verifier);

		const redirect_url = `https://${process.env.HOSTNAME}/api/v2/auth/callback`;

		const state: AuthState = await prisma.authState.create({ data: { code_verifier: code_verifier.verifier } });

		const url = getConnectUserUrl(code_challenge, redirect_url, state.state);

		return res.redirect(302, url);
	} catch (err: unknown) {
		console.error(err);
		// eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/restrict-template-expressions
		res.setHeader('X-ERROR', `${err as any}`);
		return res.status(500).send('Internal Server Error');
	}
}

export const maxDuration = 30; // This function can run for a maximum of 30 seconds
