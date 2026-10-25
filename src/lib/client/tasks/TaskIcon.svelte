<script lang="ts">
	import { getTaskIconDef } from './taskIcons.ts';

	let {
		name = 'check-square',
		size = 18,
		strokeWidth = 2,
		class: className = ''
	}: {
		name?: string | null;
		size?: number | string;
		strokeWidth?: number;
		class?: string;
	} = $props();

	const iconDef = $derived(getTaskIconDef(name));
</script>

<svg
	viewBox="0 0 24 24"
	width={size}
	height={size}
	fill="none"
	stroke="currentColor"
	stroke-width={strokeWidth}
	stroke-linecap="round"
	stroke-linejoin="round"
	class="task-icon {className}"
	aria-hidden="true"
>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html iconDef.innerHtml}
</svg>

<style>
	.task-icon {
		display: inline-block;
		vertical-align: middle;
		flex-shrink: 0;
	}
</style>
