// api/v2/ical.ts
import { prisma } from '@helper/platform/db';
import type { Request, Response, OptionalQuery } from '@helper/platform/node';

import { DEFAULT_LANGUAGE, generateCalendar } from '../../src/utils/ical';
import { getAllEntries } from '../../src/utils/blob';
import { refreshDataForUser } from '../../src/utils/fetch';
import { isValidLanguage } from '../../src/services/trakt';
import { extendEntries } from '../../src/utils/cache';
import { initializeGlobals } from '../../src/utils/globals';

function isStringORUndefined(inp: string[] | string | undefined): inp is string | undefined {
	return inp === undefined || typeof inp == 'string';
}

export default async function handler(req: Request, res: Response): Promise<Response> {
	const startTime = new Date();

	try {
		const { secret, user_id, force: force_raw, language: language_raw } = req.query as OptionalQuery;

		if (!secret || typeof secret !== 'string') {
			return res.status(400).send('Missing or invalid secret');
		}

		if (!user_id || (typeof user_id !== 'string' && typeof user_id !== 'number')) {
			return res.status(400).send('Missing or invalid id');
		}

		if (!isStringORUndefined(language_raw)) {
			return res.status(400).send('Invalid language parameter');
		}

		const language = language_raw ?? DEFAULT_LANGUAGE;

		if (!isValidLanguage(language)) {
			return res.status(400).send('Invalid language parameter');
		}

		const idNum = Number(user_id);
		if (Number.isNaN(idNum) || idNum <= 0) {
			return res.status(400).send('Invalid id parameter');
		}

		initializeGlobals();

		const user = await prisma.user.findUnique({
			where: {
				user_id: idNum,
				secret,
			},
		});

		if (user == null) {
			return res.status(401).send('Invalid credentials');
		}

		const force = !!force_raw;

		if (force) {
			const { days = '30' } = req.query as OptionalQuery;

			const daysNum = Number(days);
			if (Number.isNaN(daysNum) || daysNum <= 0) {
				return res.status(400).send('Invalid days parameter');
			}

			await refreshDataForUser(user, daysNum, force_raw === 'refresh_token');
		}

		const [originalShows, originalMovies] = await getAllEntries(user);

		const [shows, movies] = await extendEntries(originalShows, originalMovies, { language, start: startTime, runtime: { range: 'sec', amount: maxDuration } });

		const ics = generateCalendar(shows, movies, { language, user });

		res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
		res.setHeader('Cache-Control', 'public, max-age=3600');

		return res.status(200).send(ics);
	} catch (err: unknown) {
		console.error(err);
		// eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/restrict-template-expressions
		res.setHeader('X-ERROR', `${err as any}`);
		return res.status(500).send('Internal Server Error');
	}
}

export const maxDuration = 300; // This function can run for a maximum of 300 seconds
