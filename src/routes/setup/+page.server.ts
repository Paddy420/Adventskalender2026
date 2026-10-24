import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { createHousehold, createUser, hasAnyUser, isSecureRequest, startSession } from '#lib/server/auth.ts';

export const load: PageServerLoad = () => {
	if (hasAnyUser()) redirect(303, '/login');
};

export const actions: Actions = {
	default: async ({ request, cookies, url }) => {
		if (hasAnyUser()) redirect(303, '/login');
		const f = await request.formData();
		const household = String(f.get('household') ?? '').trim() || 'Unser Haushalt';
		const name = String(f.get('name') ?? '').trim();
		const username = String(f.get('username') ?? '').trim().toLowerCase();
		const password = String(f.get('password') ?? '');
		if (!name || !/^[a-z0-9._-]{2,32}$/.test(username))
			return fail(400, { error: 'Bitte Name und Benutzername (2–32 Zeichen, a–z, 0–9) angeben.', name, username, household });
		if (password.length < 8) return fail(400, { error: 'Passwort muss mindestens 8 Zeichen haben.', name, username, household });
		const hid = createHousehold(household);
		const uid = createUser(hid, name, username, password);
		startSession(uid, cookies, isSecureRequest(request, url));
		redirect(303, '/einstellungen?willkommen=1');
	}
};
