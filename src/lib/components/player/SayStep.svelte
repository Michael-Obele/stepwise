<script lang="ts">
	import type { SayStep } from '../../content/types';
	import SayText from './SayText.svelte';
	let { step }: { step: SayStep } = $props();
</script>

<SayText text={step.say} class="text-xl leading-relaxed" />
