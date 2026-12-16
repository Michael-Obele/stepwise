<script lang="ts">
    import { runnerStatus } from "../remote/index";

    const runner = runnerStatus();
</script>

<p class="text-xs text-neutral-500 dark:text-neutral-400">
    This reports the machine serving this page, not your companion. Paired
    companion tools appear in lesson Companion sections.
</p>
{#if runner.loading && !runner.current}
    <p
        role="status"
        class="mt-1 text-sm text-neutral-600 dark:text-neutral-400"
    >
        Checking runners…
    </p>
{:else if runner.error}
    <p role="alert" class="mt-1 text-sm text-red-800 dark:text-red-300">
        Runner status unavailable: {runner.error.message}
        <a
            href="/setup/run#companion"
            class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
        >
            Companion setup
        </a>
    </p>
{:else if runner.current}
    <ul class="mt-2 flex flex-col gap-2">
        {#each runner.current as status (status.language)}
            <li class="flex flex-wrap items-center gap-2 text-sm">
                <span class="font-medium">{status.language}</span>
                {#if status.present}
                    <span
                        class="rounded-full bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white"
                    >
                        Ready
                    </span>
                    <span class="text-neutral-600 dark:text-neutral-400">
                        {status.version ?? status.bin}
                    </span>
                {:else}
                    <span
                        class="rounded-full bg-neutral-500 px-2 py-0.5 text-xs font-bold text-white"
                    >
                        Not found
                    </span>
                    <a
                        href={status.installUrl}
                        target="_blank"
                        rel="noreferrer"
                        class="inline-flex min-h-11 items-center text-emerald-700 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-400"
                    >
                        Install {status.language}
                    </a>
                {/if}
            </li>
        {/each}
    </ul>
{:else}
    <p
        role="status"
        class="mt-1 text-sm text-neutral-600 dark:text-neutral-400"
    >
        Checking runners…
    </p>
{/if}
<p class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
    App server runner is used when the companion is not paired and this page is
    served locally; missing tools above still let every non-code step finish.
</p>
