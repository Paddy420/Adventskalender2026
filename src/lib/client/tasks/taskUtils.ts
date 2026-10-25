import type { Task, TaskRecurrenceType, TaskRecurrenceUnit } from '#lib/types.ts';

const MONTH_NAMES = [
	'Januar',
	'Februar',
	'März',
	'April',
	'Mai',
	'Juni',
	'Juli',
	'August',
	'September',
	'Oktober',
	'November',
	'Dezember'
];

const MONTH_SHORT = [
	'Jan.',
	'Feb.',
	'März',
	'Apr.',
	'Mai',
	'Juni',
	'Juli',
	'Aug.',
	'Sept.',
	'Okt.',
	'Nov.',
	'Dez.'
];

export function getTodayDateStr(): string {
	const d = new Date();
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${y}-${m}-${day}`;
}

export function computeDueStatus(dueDate: string | null | undefined): 'overdue' | 'today' | 'this_week' | 'later' | 'none' {
	if (!dueDate) return 'none';
	const today = getTodayDateStr();
	if (dueDate < today) return 'overdue';
	if (dueDate === today) return 'today';

	const now = new Date();
	now.setHours(0, 0, 0, 0);

	// End of current week (Sunday)
	const dayOfWeek = now.getDay() === 0 ? 7 : now.getDay(); // 1=Mon, 7=Sun
	const endOfWeek = new Date(now);
	endOfWeek.setDate(now.getDate() + (7 - dayOfWeek));

	const target = new Date(dueDate + 'T00:00:00');
	if (target <= endOfWeek) {
		return 'this_week';
	}
	return 'later';
}

export function formatDueDate(dueDate: string | null | undefined): string {
	if (!dueDate) return '';
	const today = getTodayDateStr();

	const todayD = new Date(today + 'T00:00:00');
	const targetD = new Date(dueDate + 'T00:00:00');
	const diffDays = Math.round((targetD.getTime() - todayD.getTime()) / (1000 * 60 * 60 * 24));

	if (diffDays === 0) return 'Heute';
	if (diffDays === 1) return 'Morgen';
	if (diffDays === -1) return 'Gestern';
	if (diffDays < -1) {
		const abs = Math.abs(diffDays);
		if (abs <= 7) return `Vor ${abs} Tagen`;
	}

	const day = targetD.getDate();
	const month = MONTH_SHORT[targetD.getMonth()];
	const currentYear = todayD.getFullYear();
	const targetYear = targetD.getFullYear();

	if (currentYear === targetYear) {
		return `${day}. ${month}`;
	}
	return `${day}. ${month} ${targetYear}`;
}

export function formatCompletedAt(timestamp: number | null | undefined): string {
	if (!timestamp) return '';
	const d = new Date(timestamp);
	const now = new Date();

	const isToday = d.toDateString() === now.toDateString();
	const yesterday = new Date(now);
	yesterday.setDate(now.getDate() - 1);
	const isYesterday = d.toDateString() === yesterday.toDateString();

	const timeStr = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

	if (isToday) {
		return `Heute, ${timeStr} Uhr`;
	}
	if (isYesterday) {
		return `Gestern, ${timeStr} Uhr`;
	}

	const dateStr = d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
	return `${dateStr}, ${timeStr} Uhr`;
}

export function formatRecurrence(task: {
	recurrenceType: TaskRecurrenceType;
	recurrenceInterval: number | null;
	recurrenceUnit: TaskRecurrenceUnit | null;
	seasonalMonth?: number | null;
	seasonalDay?: number | null;
}): string | null {
	if (task.recurrenceType === 'once') {
		return null;
	}

	if (task.recurrenceType === 'sliding') {
		const interval = task.recurrenceInterval ?? 1;
		const unit = task.recurrenceUnit ?? 'weeks';

		if (interval === 1) {
			switch (unit) {
				case 'days':
					return 'täglich';
				case 'weeks':
					return 'wöchentlich';
				case 'months':
					return 'monatlich';
				case 'years':
					return 'jährlich';
			}
		}

		const unitLabels: Record<TaskRecurrenceUnit, string> = {
			days: 'Tage',
			weeks: 'Wo.',
			months: 'Mon.',
			years: 'Jahre'
		};
		return `alle ${interval} ${unitLabels[unit] || unit}`;
	}

	if (task.recurrenceType === 'fixed') {
		const interval = task.recurrenceInterval ?? 1;
		const day = task.seasonalDay;
		if (day) {
			return interval === 1 ? `jeden ${day}.` : `alle ${interval} Mon. am ${day}.`;
		}
		return interval === 1 ? 'jeden Monat' : `alle ${interval} Monate`;
	}

	if (task.recurrenceType === 'seasonal') {
		const m = task.seasonalMonth;
		const d = task.seasonalDay;
		if (m && m >= 1 && m <= 12) {
			const mName = MONTH_NAMES[m - 1];
			if (d) {
				return `jährlich am ${d}. ${mName}`;
			}
			return `jährlich im ${mName}`;
		}
		return 'saisonal';
	}

	return null;
}
