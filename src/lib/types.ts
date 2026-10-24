export interface ListItem {
	id: string;
	name: string;
	qty: string;
	category: string;
	checked: boolean;
	checkedAt: number | null;
	createdBy: string | null;
	createdAt: number;
	updatedAt: number;
}

export interface Product {
	name: string;
	category: string;
	timesBought: number;
	timesAdded?: number;
	lastBoughtAt: number | null;
	isStaple?: boolean;
	intervalDays?: number | null;
	defaultQty?: string;
	hidden?: boolean;
}

export type Op =
	| { type: 'add'; id: string; name: string; qty?: string; category?: string; at: number }
	| { type: 'update'; id: string; name?: string; qty?: string; category?: string; at: number }
	| { type: 'check'; id: string; checked: boolean; at: number }
	| { type: 'delete'; id: string; at: number };

export interface ListState {
	items: ListItem[];
	products: Product[];
}

export interface ParsedItem {
	name: string;
	qty?: string;
	category?: string;
}
