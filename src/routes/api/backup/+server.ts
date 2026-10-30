import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '#lib/server/db.ts';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

export const GET: RequestHandler = async ({ locals }) => {
	const user = locals.user;
	if (!user) error(401, 'Nicht autorisiert');

	const dataDir = process.env.DATA_DIR || join(process.cwd(), 'data');
	const backupsDir = join(dataDir, 'backups');
	mkdirSync(backupsDir, { recursive: true });

	const now = new Date();
	const todayStr = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(now);
	const tempBackupFile = join(backupsDir, `temp-${Date.now()}-${Math.random().toString(36).slice(2)}.db`);
	const dailyBackupFile = join(backupsDir, `haushalt-${todayStr}.db`);

	try {
		// VACUUM INTO erzeugt eine atomare, konsistente Standalone-Kopie der Datenbank
		db.exec(`VACUUM INTO '${tempBackupFile}'`);

		// Tägliches Backup im data/backups Ordner anlegen/aktualisieren
		if (!existsSync(dailyBackupFile)) {
			try {
				copyFileSync(tempBackupFile, dailyBackupFile);
			} catch {
				/* ignore */
			}
		}

		// Ältere Backups nach 14 Tagen aufräumen
		try {
			const files = readdirSync(backupsDir);
			const cutoff = Date.now() - 14 * 86400_000;
			for (const f of files) {
				if (f.startsWith('haushalt-') && f.endsWith('.db')) {
					const p = join(backupsDir, f);
					if (statSync(p).mtimeMs < cutoff) {
						unlinkSync(p);
					}
				}
			}
		} catch {
			/* ignore prune errors */
		}

		const fileBuffer = readFileSync(tempBackupFile);
		try {
			unlinkSync(tempBackupFile);
		} catch {
			/* ignore */
		}

		return new Response(fileBuffer, {
			status: 200,
			headers: {
				'content-type': 'application/x-sqlite3',
				'content-disposition': `attachment; filename="haushaltsplaner-backup-${todayStr}.db"`,
				'content-length': String(fileBuffer.length),
				'cache-control': 'no-store, no-cache, must-revalidate'
			}
		});
	} catch (e) {
		if (existsSync(tempBackupFile)) {
			try {
				unlinkSync(tempBackupFile);
			} catch {
				/* ignore */
			}
		}
		error(500, `Backup fehlgeschlagen: ${(e as Error).message}`);
	}
};
