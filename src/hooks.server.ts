import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { SESSION_COOKIE, getSessionUser, hasAnyUser, isSecureRequest } from '#lib/server/auth.ts';

const PUBLIC = ['/login', '/setup', '/manifest.webmanifest', '/health'];

export const handle: Handle = async ({ event, resolve }) => {
	const secure = isSecureRequest(event.request, event.url);
	event.locals.user = getSessionUser(event.cookies.get(SESSION_COOKIE), event.cookies, secure);
	const path = event.url.pathname;
	const isPublic = PUBLIC.some((p) => path === p || path.startsWith(p + '/'));

	if (!event.locals.user && !isPublic) {
		if (path.startsWith('/api/')) {
			return new Response(JSON.stringify({ error: 'unauthorized' }), {
				status: 401,
				headers: { 'content-type': 'application/json' }
			});
		}
		redirect(303, hasAnyUser() ? '/login' : '/setup');
	}
	return resolve(event);
};
