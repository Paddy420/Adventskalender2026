export interface TaskIconDef {
	id: string;
	label: string;
	innerHtml: string;
}

export const TASK_ICONS: TaskIconDef[] = [
	{
		id: 'check-square',
		label: 'Standard / Allgemein',
		innerHtml: '<rect width="18" height="18" x="3" y="3" rx="2" /><path d="m9 12 2 2 4-4" />'
	},
	{
		id: 'home',
		label: 'Zuhause / Wohnen',
		innerHtml: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" />'
	},
	{
		id: 'flower',
		label: 'Garten & Pflanzen',
		innerHtml:
			'<path d="M12 7.5a4.5 4.5 0 1 1 4.5 4.5M12 7.5A4.5 4.5 0 1 0 7.5 12M12 7.5V9m4.5 3a4.5 4.5 0 1 1-4.5 4.5M16.5 12H15m-4.5 4.5a4.5 4.5 0 1 1-4.5-4.5M12 16.5V15m-4.5-3A4.5 4.5 0 1 1 12 7.5M7.5 12H9" /><circle cx="12" cy="12" r="2.5" />'
	},
	{
		id: 'car',
		label: 'Auto & Mobilität',
		innerHtml:
			'<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" /><circle cx="7" cy="17" r="2" /><circle cx="17" cy="17" r="2" /><path d="M5 17H2v-6l2-5h9l4 5h4" />'
	},
	{
		id: 'file-text',
		label: 'Papierkram & Finanzen',
		innerHtml:
			'<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" /><path d="M14 2v4a2 2 0 0 0 2 2h4" /><path d="M10 9H8" /><path d="M16 13H8" /><path d="M16 17H8" />'
	},
	{
		id: 'tool',
		label: 'Reparatur & Werkstatt',
		innerHtml:
			'<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />'
	},
	{
		id: 'briefcase',
		label: 'Arbeit & Büro',
		innerHtml: '<rect width="20" height="14" x="2" y="7" rx="2" ry="2" /><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />'
	},
	{
		id: 'shopping-cart',
		label: 'Besorgungen',
		innerHtml:
			'<circle cx="8" cy="21" r="1" /><circle cx="19" cy="21" r="1" /><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />'
	},
	{
		id: 'heart',
		label: 'Gesundheit & Selfcare',
		innerHtml: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />'
	},
	{
		id: 'sparkles',
		label: 'Putzen & Sauberkeit',
		innerHtml:
			'<path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" /><path d="M5 3v4" /><path d="M19 17v4" /><path d="M3 5h4" /><path d="M17 19h4" />'
	},
	{
		id: 'calendar',
		label: 'Termine & Fristen',
		innerHtml:
			'<rect width="18" height="18" x="3" y="4" rx="2" ry="2" /><line x1="16" x2="16" y1="2" y2="6" /><line x1="8" x2="8" y1="2" y2="6" /><line x1="3" x2="21" y1="10" y2="10" />'
	},
	{
		id: 'alert-circle',
		label: 'Wichtig & Dringend',
		innerHtml: '<circle cx="12" cy="12" r="10" /><line x1="12" x2="12" y1="8" y2="12" /><line x1="12" x2="12.01" y1="16" y2="16" />'
	},
	{
		id: 'utensils',
		label: 'Küche & Kochen',
		innerHtml:
			'<path d="M18 2v6a3 3 0 0 1-3 3 3 3 0 0 1-3-3V2" /><path d="M15 2v18" /><path d="M5 2v8a4 4 0 0 0 4 4 4 4 0 0 0 4-4V2" /><path d="M9 14v6" />'
	},
	{
		id: 'bath',
		label: 'Bad & Wäsche',
		innerHtml:
			'<path d="M9 6 6.5 3.5a1.5 1.5 0 0 0-1-.5C4.683 3 4 3.683 4 4.5V17a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" /><line x1="10" x2="10" y1="5" y2="5" /><line x1="8" x2="8" y1="7" y2="7" /><line x1="7" x2="7" y1="9" y2="9" /><path d="M2 12h20" />'
	},
	{
		id: 'trash-2',
		label: 'Müll & Entsorgung',
		innerHtml:
			'<path d="M3 6h18" /><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" /><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" /><line x1="10" x2="10" y1="11" y2="17" /><line x1="14" x2="14" y1="11" y2="17" />'
	}
];

export const DEFAULT_TASK_ICON = 'check-square';

const iconMap = new Map<string, TaskIconDef>(TASK_ICONS.map((i) => [i.id, i]));

export function getTaskIconDef(name: string | null | undefined): TaskIconDef {
	if (name && iconMap.has(name)) {
		return iconMap.get(name)!;
	}
	return iconMap.get(DEFAULT_TASK_ICON)!;
}
