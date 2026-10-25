import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => {
	const params = new URLSearchParams(url.searchParams);
	params.set('view', 'rezepte');
	throw redirect(302, `/essensplan?${params.toString()}`);
};
