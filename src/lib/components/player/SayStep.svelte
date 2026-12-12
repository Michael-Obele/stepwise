<script lang="ts">
	import type { SayStep } from '../../content/types';
	let { step }: { step: SayStep } = $props();
</script>

<p class="text-xl leading-relaxed">{step.say}</p>
