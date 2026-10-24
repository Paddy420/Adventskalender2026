import type { RequestHandler } from './$types';
import { subscribe } from '#lib/server/events.ts';

export const GET: RequestHandler = ({ locals, request }) => {
	const householdId = locals.user!.householdId;
	const encoder = new TextEncoder();
	let cleanup = () => {};

	const stream = new ReadableStream({
		start(controller) {
			const send = (event: string, data: unknown) =>
				controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
			send('hello', {});
			const unsubscribe = subscribe(householdId, send);
			// Keepalive, damit Proxies (Traefik) die Verbindung nicht schließen.
			const ping = setInterval(() => controller.enqueue(encoder.encode(`: ping\n\n`)), 25_000);
			cleanup = () => {
				clearInterval(ping);
				unsubscribe();
			};
			request.signal.addEventListener('abort', () => {
				cleanup();
				try {
					controller.close();
				} catch {
					/* already closed */
				}
			});
		},
		cancel() {
			cleanup();
		}
	});

	return new Response(stream, {
		headers: {
			'content-type': 'text/event-stream',
			'cache-control': 'no-store, no-transform',
			connection: 'keep-alive',
			'x-accel-buffering': 'no'
		}
	});
};
