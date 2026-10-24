import type { RequestHandler } from './$types';
import { db } from '#lib/server/db.ts';

export const GET: RequestHandler = () => {
	db.prepare('SELECT 1').get();
	return new Response('ok');
};
