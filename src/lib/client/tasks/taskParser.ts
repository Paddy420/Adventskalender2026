import type { TaskCategory } from '#lib/types.ts';

export interface ParsedTaskResult {
	title: string;
	categoryId: string;
	assignedTo: string | null;
	dueDate: string | null;
	recurrenceType: 'once' | 'sliding' | 'fixed' | 'seasonal';
	recurrenceInterval: number | null;
	recurrenceUnit: 'days' | 'weeks' | 'months' | 'years' | null;
	seasonalMonth: number | null;
	seasonalDay: number | null;
	notes: string;
}

const GERMAN_WEEKDAYS: Record<string, number> = {
	sonntag: 0,
	so: 0,
	montag: 1,
	mo: 1,
	dienstag: 2,
	di: 2,
	mittwoch: 3,
	mi: 3,
	donnerstag: 4,
	do: 4,
	freitag: 5,
	fr: 5,
	samstag: 6,
	sa: 6,
	sonnabend: 6
};

const GERMAN_MONTHS: Record<string, number> = {
	januar: 1,
	jan: 1,
	februar: 2,
	feb: 2,
	märz: 3,
	maerz: 3,
	mrz: 3,
	april: 4,
	apr: 4,
	mai: 5,
	juni: 6,
	jun: 6,
	juli: 7,
	jul: 7,
	august: 8,
	aug: 8,
	september: 9,
	sept: 9,
	sep: 9,
	oktober: 10,
	okt: 10,
	november: 11,
	nov: 11,
	dezember: 12,
	dez: 12
};

const CATEGORY_KEYWORDS: Record<string, string[]> = {
	garten: [
		'rasen',
		'mähen',
		'maehen',
		'unkraut',
		'blumen',
		'pflanzen',
		'pflanze',
		'beet',
		'hecke',
		'gießen',
		'giessen',
		'laub',
		'terrasse',
		'balkon',
		'garten',
		'grasmähen',
		'saat',
		'säen',
		'düngen',
		'duengen'
	],
	auto: [
		'auto',
		'pkw',
		'kfz',
		'tüv',
		'tuev',
		'reifen',
		'winterreifen',
		'sommerreifen',
		'ölwechsel',
		'oelwechsel',
		'tanken',
		'waschanlage',
		'inspektion',
		'scheibenwischer',
		'aussaugen',
		'autowäsche',
		'autowaesche',
		'werkstatt'
	],
	finanzen: [
		'steuer',
		'steuererklärung',
		'steuererklaerung',
		'rechnung',
		'überweisen',
		'ueberweisen',
		'überweisung',
		'ueberweisung',
		'brief',
		'vertrag',
		'kündigen',
		'kuendigen',
		'kündigung',
		'kuendigung',
		'bank',
		'versicherung',
		'amt',
		'ausweis',
		'post',
		'papierkram',
		'finanzamt',
		'unterlagen',
		'konto'
	],
	haushalt: [
		'putzen',
		'wischen',
		'saugen',
		'staubsaugen',
		'staub',
		'wäsche',
		'waesche',
		'bad',
		'badezimmer',
		'küche',
		'kueche',
		'spülmaschine',
		'spuelmaschine',
		'müll',
		'muell',
		'abfalleimer',
		'fenster',
		'bettwäsche',
		'bettwaesche',
		'kühlschrank',
		'kuehlschrank',
		'aufräumen',
		'aufraeumen',
		'abstauben',
		'bügeln',
		'buegeln',
		'fegen',
		'keller',
		'dunstabzug',
		'backofen',
		'abwasch',
		'geschirr',
		'einkaufen'
	]
};

function pad(n: number): string {
	return String(n).padStart(2, '0');
}

function formatDate(y: number, m: number, d: number): string {
	return `${y}-${pad(m)}-${pad(d)}`;
}

function addDays(dateStr: string, days: number): string {
	const [y, m, d] = dateStr.split('-').map(Number);
	const date = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
	return date.toISOString().slice(0, 10);
}

function getNextWeekdayDate(refDateStr: string, targetWeekday: number): string {
	const [y, m, d] = refDateStr.split('-').map(Number);
	const curDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
	const curWeekday = curDate.getUTCDay(); // 0 = Sun, 1 = Mon ...

	let diff = targetWeekday - curWeekday;
	if (diff <= 0) {
		diff += 7;
	}
	return addDays(refDateStr, diff);
}

function matchWord(text: string, pattern: string, flags: string = 'iu'): RegExpMatchArray | null {
	const re = new RegExp(`(?:^|[^\\p{L}\\p{N}])(${pattern})(?=[^\\p{L}\\p{N}]|$)`, flags);
	return text.match(re);
}

function removeMatched(text: string, match: RegExpMatchArray): string {
	if (!match || match.index === undefined) return text;
	const matchText = match[1] || match[0];
	const idx = match.index + match[0].indexOf(matchText);
	return text.slice(0, idx) + ' ' + text.slice(idx + matchText.length);
}

export function parseQuickTaskInput(
	rawInput: string,
	categories: TaskCategory[] = [],
	members: Array<{ id: string; name: string }> = [],
	refDateStr?: string
): ParsedTaskResult {
	const text = rawInput.trim();
	if (!text) {
		return {
			title: '',
			categoryId: categories[0]?.id || '',
			assignedTo: null,
			dueDate: null,
			recurrenceType: 'once',
			recurrenceInterval: null,
			recurrenceUnit: null,
			seasonalMonth: null,
			seasonalDay: null,
			notes: ''
		};
	}

	const today = refDateStr || new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
	const [curY, curM, curD] = today.split('-').map(Number);

	let work = ` ${text} `;
	let matchedCategory: TaskCategory | null = null;
	let assignedTo: string | null = null;
	let dueDate: string | null = null;
	let recurrenceType: ParsedTaskResult['recurrenceType'] = 'once';
	let recurrenceInterval: number | null = null;
	let recurrenceUnit: ParsedTaskResult['recurrenceUnit'] = null;
	let seasonalMonth: number | null = null;
	let seasonalDay: number | null = null;

	// 1. Assignee via @Name
	for (const m of members) {
		const reAt = new RegExp(`@${m.name}\\b`, 'i');
		if (reAt.test(work)) {
			assignedTo = m.id;
			work = work.replace(reAt, ' ');
			break;
		}
	}

	// Assignee via "Name: ..." am Anfang
	if (!assignedTo) {
		for (const m of members) {
			const rePrefix = new RegExp(`^\\s*${m.name}\\s*:\\s*`, 'i');
			if (rePrefix.test(work)) {
				assignedTo = m.id;
				work = work.replace(rePrefix, ' ');
				break;
			}
		}
	}

	// Assignee via "... für Name" am Ende
	if (!assignedTo) {
		for (const m of members) {
			const reSuffix = new RegExp(`\\s+(?:für|fuer)\\s+${m.name}\\s*$`, 'i');
			if (reSuffix.test(work)) {
				assignedTo = m.id;
				work = work.replace(reSuffix, ' ');
				break;
			}
		}
	}

	// 2. Kategorie via #Hashtag
	const hashtagMatch = work.match(/#([a-zA-ZäöüÄÖÜß0-9_-]+)/);
	if (hashtagMatch) {
		const tag = hashtagMatch[1].toLowerCase();
		const found = categories.find(
			(c) =>
				c.name.toLowerCase() === tag ||
				c.name.toLowerCase().includes(tag) ||
				tag.includes(c.name.toLowerCase())
		);
		if (found) {
			matchedCategory = found;
			work = work.replace(hashtagMatch[0], ' ');
		}
	}

	// Kategorie via Prefix "Kategorie: ..."
	if (!matchedCategory) {
		for (const c of categories) {
			const reCatPrefix = new RegExp(`^\\s*${c.name.replace('&', '\\&')}\\s*:\\s*`, 'i');
			if (reCatPrefix.test(work)) {
				matchedCategory = c;
				work = work.replace(reCatPrefix, ' ');
				break;
			}
		}
	}

	// 3. Wiederholungen (Recurrence)
	// "alle X Tage / Wochen / Monate / Jahre"
	const alleIntervallMatch = matchWord(work, 'alle\\s+(\\d+)\\s*(tage?|wochen?|monate?|jahre?)');
	if (alleIntervallMatch) {
		const innerMatch = alleIntervallMatch[1].match(/alle\s+(\d+)\s*(tage?|wochen?|monate?|jahre?)/i);
		if (innerMatch) {
			const interval = parseInt(innerMatch[1], 10);
			const unitRaw = innerMatch[2].toLowerCase();
			recurrenceType = 'sliding';
			recurrenceInterval = interval;
			if (unitRaw.startsWith('tag')) recurrenceUnit = 'days';
			else if (unitRaw.startsWith('woch')) recurrenceUnit = 'weeks';
			else if (unitRaw.startsWith('monat')) recurrenceUnit = 'months';
			else if (unitRaw.startsWith('jahr')) recurrenceUnit = 'years';
		}
		work = removeMatched(work, alleIntervallMatch);
	}

	// "alle halbe Jahre" / "alle 6 Monate" / "halbjährlich"
	if (recurrenceType === 'once') {
		const halfYearMatch = matchWord(work, 'halbjährlich|halbjaehrlich|alle\\s+halbe\\s+jahre|alle\\s+6\\s+monate');
		if (halfYearMatch) {
			recurrenceType = 'sliding';
			recurrenceInterval = 6;
			recurrenceUnit = 'months';
			work = removeMatched(work, halfYearMatch);
		}
	}

	// "jeden Tag" / "täglich"
	if (recurrenceType === 'once') {
		const dailyMatch = matchWord(work, 'täglich|taeglich|jeden\\s+tag');
		if (dailyMatch) {
			recurrenceType = 'fixed';
			recurrenceInterval = 1;
			recurrenceUnit = 'days';
			work = removeMatched(work, dailyMatch);
		}
	}

	// "jede Woche" / "wöchentlich"
	if (recurrenceType === 'once') {
		const weeklyMatch = matchWord(work, 'wöchentlich|woechentlich|jede\\s+woche');
		if (weeklyMatch) {
			recurrenceType = 'fixed';
			recurrenceInterval = 1;
			recurrenceUnit = 'weeks';
			work = removeMatched(work, weeklyMatch);
		}
	}

	// "jeden Monat" / "monatlich"
	if (recurrenceType === 'once') {
		const monthlyMatch = matchWord(work, 'monatlich|jeden\\s+monat');
		if (monthlyMatch) {
			recurrenceType = 'sliding';
			recurrenceInterval = 1;
			recurrenceUnit = 'months';
			work = removeMatched(work, monthlyMatch);
		}
	}

	// "jedes Jahr" / "jährlich"
	if (recurrenceType === 'once') {
		const yearlyMatch = matchWord(work, 'jährlich|jaehrlich|jedes\\s+jahr');
		if (yearlyMatch) {
			recurrenceType = 'sliding';
			recurrenceInterval = 1;
			recurrenceUnit = 'years';
			work = removeMatched(work, yearlyMatch);
		}
	}

	// "jeden Montag" / "jeden Dienstag" ...
	if (recurrenceType === 'once') {
		const jedenWochentagMatch = matchWord(work, 'jeden\\s+(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonnabend|sonntag)');
		if (jedenWochentagMatch) {
			const inner = jedenWochentagMatch[1].match(/jeden\s+([a-zäöüß]+)/i);
			if (inner) {
				const dayName = inner[1].toLowerCase();
				const targetWeekday = GERMAN_WEEKDAYS[dayName];
				recurrenceType = 'fixed';
				recurrenceInterval = 1;
				recurrenceUnit = 'weeks';
				if (targetWeekday !== undefined) {
					dueDate = getNextWeekdayDate(today, targetWeekday);
				}
			}
			work = removeMatched(work, jedenWochentagMatch);
		}
	}

	// Saisonal: "im Oktober", "im Mai", etc.
	if (recurrenceType === 'once') {
		const imMonatMatch = matchWord(work, '(?:im|jeden)\\s+(januar|februar|märz|maerz|april|mai|juni|juli|august|september|oktober|november|dezember)');
		if (imMonatMatch) {
			const inner = imMonatMatch[1].match(/(?:im|jeden)\s+([a-zäöüß]+)/i);
			if (inner) {
				const monthNum = GERMAN_MONTHS[inner[1].toLowerCase()];
				if (monthNum) {
					recurrenceType = 'seasonal';
					seasonalMonth = monthNum;
					seasonalDay = 1;
					const targetYear = monthNum < curM || (monthNum === curM && curD > 1) ? curY + 1 : curY;
					dueDate = formatDate(targetYear, monthNum, 1);
				}
			}
			work = removeMatched(work, imMonatMatch);
		}
	}

	// 4. Fälligkeitsdatum (Due Date), falls noch nicht aus Recurrence gesetzt
	if (!dueDate) {
		// "übermorgen"
		const uebermorgenMatch = matchWord(work, 'übermorgen|uebermorgen');
		if (uebermorgenMatch) {
			dueDate = addDays(today, 2);
			work = removeMatched(work, uebermorgenMatch);
		}
	}

	if (!dueDate) {
		// "morgen"
		const morgenMatch = matchWord(work, 'morgen');
		if (morgenMatch) {
			dueDate = addDays(today, 1);
			work = removeMatched(work, morgenMatch);
		}
	}

	if (!dueDate) {
		// "heute"
		const heuteMatch = matchWord(work, 'heute');
		if (heuteMatch) {
			dueDate = today;
			work = removeMatched(work, heuteMatch);
		}
	}

	if (!dueDate) {
		// Wochentag: "am Freitag", "nächsten Montag", "kommenden Dienstag", oder einfach "Freitag"
		const wochentagMatch = matchWord(work, '(?:am\\s+|nächsten\\s+|naechsten\\s+|kommenden\\s+)?(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonnabend|sonntag)');
		if (wochentagMatch) {
			const inner = wochentagMatch[1].match(/(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonnabend|sonntag)/i);
			if (inner) {
				const dayName = inner[1].toLowerCase();
				const targetWeekday = GERMAN_WEEKDAYS[dayName];
				if (targetWeekday !== undefined) {
					dueDate = getNextWeekdayDate(today, targetWeekday);
				}
			}
			work = removeMatched(work, wochentagMatch);
		}
	}

	if (!dueDate) {
		// Absolutes Datum: "15.11.", "15.11.2026", "am 15.11.", "bis 15.11."
		const dateMatch = work.match(/\b(?:am\s+|bis\s+)?(\d{1,2})\.(\d{1,2})\.(?:\s*(\d{2,4}))?(?!\d)/i);
		if (dateMatch) {
			const day = parseInt(dateMatch[1], 10);
			const month = parseInt(dateMatch[2], 10);
			let year = dateMatch[3] ? parseInt(dateMatch[3], 10) : curY;
			if (year < 100) year += 2000;
			if (!dateMatch[3]) {
				const candidate = formatDate(curY, month, day);
				if (candidate < today) {
					year = curY + 1;
				}
			}
			dueDate = formatDate(year, month, day);
			work = work.replace(dateMatch[0], ' ');
		}
	}

	// 5. Kategorie-Erkennung via Keywords (falls noch nicht gesetzt)
	if (!matchedCategory) {
		const workLower = work.toLowerCase();
		for (const [key, words] of Object.entries(CATEGORY_KEYWORDS)) {
			const hit = words.some((w) => {
				const re = new RegExp(`(?:^|[^\\p{L}\\p{N}])${w}(?=[^\\p{L}\\p{N}]|$)`, 'iu');
				return re.test(workLower);
			});
			if (hit) {
				const target = categories.find((c) => {
					const cn = c.name.toLowerCase();
					if (key === 'garten' && cn.includes('garten')) return true;
					if (key === 'auto' && (cn.includes('auto') || cn.includes('kfz'))) return true;
					if (key === 'finanzen' && (cn.includes('finanz') || cn.includes('papier'))) return true;
					if (key === 'haushalt' && (cn.includes('haushalt') || cn.includes('haus'))) return true;
					return false;
				});
				if (target) {
					matchedCategory = target;
					break;
				}
			}
		}
	}

	// Fallback Kategorie: Erste gefundene Kategorie oder Standard
	const categoryId = matchedCategory?.id || categories[0]?.id || '';

	// 6. Aufgabentitel bereinigen
	let title = work
		.replace(/^[,\s:\-]+/, '')
		.replace(/[,\s:\-]+$/, '')
		.replace(/\s{2,}/g, ' ')
		.trim();

	// Falls durch das Entfernen nichts mehr übrig blieb, nimm den ursprünglichen Text
	if (!title) {
		title = text;
	}

	// Ersten Buchstaben großschreiben
	title = title.charAt(0).toUpperCase() + title.slice(1);

	return {
		title,
		categoryId,
		assignedTo,
		dueDate,
		recurrenceType,
		recurrenceInterval,
		recurrenceUnit,
		seasonalMonth,
		seasonalDay,
		notes: ''
	};
}
