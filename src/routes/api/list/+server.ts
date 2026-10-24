import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getState } from '#lib/server/list.ts';

export const GET: RequestHandler = ({ locals }) => {
	return json(getState(locals.user!.householdId), { headers: { 'cache-control': 'no-store' } });
};
