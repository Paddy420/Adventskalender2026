import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { checkLogin, createUser, endSession, householdMembers, setPassword, usernameTaken } from '#lib/server/auth.ts';
import { aiEnabled, aiModel } from '#lib/server/ai.ts';

export const load: PageServerLoad = ({ locals, url }) => {
	const user = locals.user!;
	return {
		user: { id: user.id, name: user.name },
		members: householdMembers(user.householdId),
		ai: { enabled: aiEnabled(), model: aiModel() },
		welcome: url.searchParams.has('willkommen')
	};
};

export const actions: Actions = {
	addMember: async ({ request, locals }) => {
		const f = await request.formData();
		const name = String(f.get('name') ?? '').trim();
		const username = String(f.get('username') ?? '').trim().toLowerCase();
		const password = String(f.get('password') ?? '');
		if (!name || !/^[a-z0-9._-]{2,32}$/.test(username))
			return fail(400, { memberError: 'Bitte Name und Benutzername (2–32 Zeichen, a–z, 0–9) angeben.' });
		if (password.length < 8) return fail(400, { memberError: 'Passwort muss mindestens 8 Zeichen haben.' });
		if (usernameTaken(username)) return fail(400, { memberError: 'Benutzername ist schon vergeben.' });
		createUser(locals.user!.householdId, name, username, password);
		return { memberOk: `${name} kann sich jetzt mit „${username}“ anmelden.` };
	},
	password: async ({ request, locals }) => {
		const f = await request.formData();
		const user = locals.user!;
		if (!checkLogin(user.username, String(f.get('current') ?? '')))
			return fail(400, { pwError: 'Aktuelles Passwort ist falsch.' });
		const next = String(f.get('next') ?? '');
		if (next.length < 8) return fail(400, { pwError: 'Neues Passwort muss mindestens 8 Zeichen haben.' });
		setPassword(user.id, next);
		return { pwOk: 'Passwort geändert.' };
	},
	logout: async ({ cookies }) => {
		endSession(cookies);
		redirect(303, '/login');
	}
};
