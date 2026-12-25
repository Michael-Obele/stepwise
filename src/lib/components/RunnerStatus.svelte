<script lang="ts">
    import { onMount } from "svelte";
    import { Button } from "#lib/components/ui/button/index.js";
    import { runnerStatus } from "#lib/remote/index";
    import {
        companionStatus,
        companionStatusDetail,
        refreshCompanionStatus,
    } from "#lib/runner/companionStatus.svelte";
    import { toast } from "svelte-sonner";

    const runner = runnerStatus();
    let companionChecking = $state(false);
    let isLoopbackPage = $state(false);
    onMount(() => {
        isLoopbackPage = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(
            window.location.hostname.toLowerCase(),
        );
    });

    async function checkCompanion() {
        if (companionChecking) return;
        companionChecking = true;
        try {
            const result = await refreshCompanionStatus();
            const detail = companionStatusDetail(result);
            if (result.kind === "ok") toast.success(detail);
            else if (result.kind === "unknown") toast.message(detail);
            else toast.error(detail);
        } finally {
            companionChecking = false;
        }
    }
</script>

<p class="text-xs text-neutral-500 dark:text-neutral-400">
    This reports the machine serving this page, not your companion. Paired
    companion tools appear in lesson Companion sections.
</p>
<div class="mt-2 flex flex-wrap items-center gap-2">
    <p
        class="text-sm text-neutral-600 dark:text-neutral-400"
        aria-live="polite"
    >
        {companionStatusDetail(companionStatus)}
    </p>
    <Button
        type="button"
        variant="outline"
        class="min-h-11"
        onclick={() => void checkCompanion()}
        disabled={companionChecking}
    >
        {companionChecking ? "Checking…" : "Check again"}
    </Button>
</div>
{#if !isLoopbackPage && companionStatus.kind !== "ok"}
    <p class="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
        Your browser may ask permission to reach the companion on this device;
        choose Allow. If it stays unreachable, save an HTTPS companion address
        (a tunnel) in Setup instead.
    </p>
{/if}
<div
    class="transition-opacity duration-200 {runner.loading
        ? 'opacity-60'
        : 'opacity-100'} {isLoopbackPage ? 'min-h-28' : ''}"
>
{#if runner.loading && !runner.current}
    <p
        role="status"
        class="mt-1 text-sm text-neutral-600 dark:text-neutral-400"
    >
        Checking runners…
    </p>
{:else if runner.current?.kind === "loopback-only"}
    <p
        role="status"
        class="mt-1 text-sm text-neutral-600 dark:text-neutral-400"
    >
        The app-server runner only runs when this site is served from your own
        machine. On this deployed site, code runs through the companion on
        your computer.
        <a
            href="/setup/run#companion"
            class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
        >
            Companion setup
        </a>
    </p>
{:else if runner.error}
    {#if isLoopbackPage}
    <p role="alert" class="mt-1 text-sm text-red-800 dark:text-red-300">
        Runner status unavailable: {runner.error.message}
        <a
            href="/setup/run#companion"
            class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
        >
            Companion setup
        </a>
    </p>
    {:else}
    <p
        role="status"
        class="mt-1 text-sm text-neutral-600 dark:text-neutral-400"
    >
        The app-server runner is not available on this deployment. Use the
        companion below.
        <a
            href="/setup/run#companion"
            class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
        >
            Companion setup
        </a>
    </p>
    {/if}
{:else if runner.current?.kind === "local"}
    <ul class="mt-2 flex flex-col gap-2">
        {#each runner.current.profiles as status (status.language)}
            <li class="flex flex-wrap items-center gap-2 text-sm">
                <span class="font-medium">{status.language}</span>
                {#if status.present}
                    <span
                        class="rounded-md bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white"
                    >
                        Ready
                    </span>
                    <span class="text-neutral-600 dark:text-neutral-400">
                        {status.version ?? status.bin}
                    </span>
                {:else}
                    <span
                        class="rounded-md bg-neutral-500 px-2 py-0.5 text-xs font-bold text-white"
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
</div>
<p class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
    {#if runner.current?.kind === "loopback-only"}
        Reading lessons works without any runner; code steps run through your
        companion once paired.
    {:else}
        App server runner is used when the companion is not paired and this
        page is served locally; missing tools above still let every non-code
        step finish.
    {/if}
</p>
