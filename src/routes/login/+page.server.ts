import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { checkLogin, hasAnyUser, isSecureRequest, startSession } from '#lib/server/auth.ts';

export const load: PageServerLoad = ({ locals }) => {
	if (locals.user) redirect(303, '/');
	if (!hasAnyUser()) redirect(303, '/setup');
};

export const actions: Actions = {
	default: async ({ request, cookies, url }) => {
		const f = await request.formData();
		const username = String(f.get('username') ?? '');
		const uid = checkLogin(username, String(f.get('password') ?? ''));
		if (!uid) return fail(400, { error: 'Benutzername oder Passwort falsch.', username });
		startSession(uid, cookies, isSecureRequest(request, url));
		redirect(303, '/');
	}
};
