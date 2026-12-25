<script lang="ts">
	import { onMount } from "svelte";
	import QRCode from "qrcode";
	import {
		COMPANION_HOST_KEY,
		COMPANION_PORT_KEY,
		buildCompanionBaseUrl,
		companionBaseUrl,
		companionHealthAt,
		decodePairPayload,
		encodePairPayload,
		shouldWriteCompanionStatus,
		defaultCompanionHost,
		getCompanionHost,
		isPrivateLanHost,
		getCompanionPort,
		getCompanionToken,
		normalizeCompanionHost,
		normalizeTunnelAddress,
		saveCompanionHost,
		saveCompanionPort,
		saveCompanionToken,
		splitCompanionAddress,
		verifyCompanionToken,
	} from "#lib/runner/clientRun";
	import {
		companionStatus,
		companionStatusPhrase,
		ensureCompanionStatusPolling,
		mapCompanionStatusKind,
		setCompanionStatusFromChecks,
	} from "#lib/runner/companionStatus.svelte";
	import { toast } from "svelte-sonner";
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
	import EyeIcon from "@lucide/svelte/icons/eye";
	import EyeOffIcon from "@lucide/svelte/icons/eye-off";
	import * as CodeBlock from "#lib/components/ui/code-block/index.js";
	import { Button } from "#lib/components/ui/button/index.js";
	import { Input } from "#lib/components/ui/input/index.js";
	import { Label } from "#lib/components/ui/label/index.js";
	import * as Select from "#lib/components/ui/select/index.js";
	let {
		onTokenSaved,
		forceOpen = false,
	}: { onTokenSaved?: () => void; forceOpen?: boolean } = $props();
	let draft = $state("");
	let showToken = $state(false);
	let draftHost = $state(
		typeof window !== "undefined"
			? defaultCompanionHost(window.location.hostname)
			: "127.0.0.1",
	);
	let hostProblem = $state("");
	let draftPort = $state<number>(18923);
	let status = $state("No companion token saved in this browser yet.");
	let originProblem = $state<{
		origin: string;
		configPath: string | null;
	} | null>(null);
	let tokenProblem = $state(false);
	let outdatedProblem = $state(false);
	let currentOrigin = $state("");
	let pageKind = $state<"loopback" | "lan" | "public" | "">("");
	let qrDataUrl = $state("");
	let qrOpen = $state(false);
	let qrBusy = $state(false);
	let qrService = $state<"tailscale" | "cloudflare" | "other">("tailscale");
	let tunnelAddress = $state("");
	const PAIR_TUNNEL_KEY = "stepwise-pair-tunnel-address";
	const PAIR_TUNNEL_SERVICES = [
		{ value: "tailscale", label: "Tailscale Serve or Funnel" },
		{ value: "cloudflare", label: "Cloudflare Tunnel" },
		{ value: "other", label: "Other HTTPS tunnel" },
	] as const;
	const tunnelPlaceholder = $derived(
		qrService === "cloudflare"
			? "https://your-tunnel.trycloudflare.com"
			: qrService === "other"
				? "https://tunnel.yourdomain.example"
				: "https://your-machine.your-tailnet.ts.net",
	);
	// An https address (a tunnel in front of the companion) carries its own
	// port, so the separate port field only applies to an http address.
	let httpsHost = $derived(
		(normalizeCompanionHost(draftHost) ?? "").startsWith("https://"),
	);
	// Unsaved pairing drafts survive navigation in localStorage (same
	// posture as the saved token). Precedence per field on load: saved
	// endpoint value > draft > smart/initial default. The autosave effect
	// is gated until drafts have loaded, and suppressed after a successful
	// Save (which clears the draft keys) until the next user edit.
	const DRAFT_TOKEN_KEY = "stepwise-companion-draft-token";
	const DRAFT_HOST_KEY = "stepwise-companion-draft-host";
	const DRAFT_PORT_KEY = "stepwise-companion-draft-port";
	// A check against one address must not hang the pairing box or the
	// shared status forever when a tunnel accepts /health but stalls.
	const COMPANION_CHECK_TIMEOUT_MS = 4000;
	let draftsLoaded = $state(false);
	let draftAutosaveSuppressed = $state(false);
	$effect(() => {
		const token = draft;
		const host = draftHost;
		const port = draftPort;
		const tunnel = tunnelAddress;
		if (!draftsLoaded || draftAutosaveSuppressed) return;
		const timer = setTimeout(() => {
			try {
				if (token.trim().length > 0)
					localStorage.setItem(DRAFT_TOKEN_KEY, token);
				else localStorage.removeItem(DRAFT_TOKEN_KEY);
				if (host.trim().length > 0)
					localStorage.setItem(DRAFT_HOST_KEY, host);
				else localStorage.removeItem(DRAFT_HOST_KEY);
				if (Number.isFinite(port))
					localStorage.setItem(DRAFT_PORT_KEY, String(port));
				else localStorage.removeItem(DRAFT_PORT_KEY);
				if (tunnel.trim().length > 0)
					localStorage.setItem(PAIR_TUNNEL_KEY, tunnel);
				else localStorage.removeItem(PAIR_TUNNEL_KEY);
			} catch {
				// Storage unavailable (private mode, quota): drafts simply do not persist.
			}
		}, 400);
		return () => clearTimeout(timer);
	});
	const allowedOriginsSnippet = $derived(
		'"allowedOrigins": ["' +
			(currentOrigin || originProblem?.origin || "") +
			'"]',
	);
	async function copyText(text: string): Promise<void> {
		try {
			await navigator.clipboard.writeText(text);
			toast.success("Site address copied.");
		} catch {
			toast.error("Copy failed. Select the text and copy it by hand.");
		}
	}
	onMount(async () => {
		currentOrigin = window.location.origin;
		const pageHostname = window.location.hostname.toLowerCase();
		pageKind = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(pageHostname)
			? "loopback"
			: isPrivateLanHost(window.location.hostname)
				? "lan"
				: "public";
		// QR pairing: a #pair= fragment carries the token and candidate
		// addresses. Consume it before the draft restore below so a stale
		// draft cannot overwrite the paired values.
		if (window.location.hash.startsWith("#pair=")) {
			const payload = decodePairPayload(
				window.location.hash.slice("#pair=".length),
			);
			let handled = false;
			if (payload) {
				try {
					for (const candidate of payload.a) {
						const address = splitCompanionAddress(candidate);
						if (address === null) continue;
						draftHost = address.host;
						if (!address.host.startsWith("https://")) {
							draftPort = Number.parseInt(
								address.port ?? getCompanionPort(),
								10,
							);
						}
						draft = payload.t;
						hostProblem = "";
						handled = true;
						draftAutosaveSuppressed = true;
						saveCompanionToken(draft);
						saveCompanionPort(draftPort);
						saveCompanionHost(draftHost);
						try {
							localStorage.removeItem(DRAFT_TOKEN_KEY);
							localStorage.removeItem(DRAFT_HOST_KEY);
							localStorage.removeItem(DRAFT_PORT_KEY);
						} catch {
							// Storage unavailable: drafts simply do not persist.
						}
						await checkConnection(true);
						if (status.startsWith("Companion reachable.")) {
							onTokenSaved?.();
							break;
						}
					}
				} catch {
					// The fragment is stripped below regardless.
				}
			}
			try {
				window.history.replaceState(
					null,
					"",
					window.location.pathname + window.location.search,
				);
			} catch {
				// History unavailable: pairing already happened above.
			}
			if (handled) {
				draftsLoaded = true;
				ensureCompanionStatusPolling();
				return;
			}
		}
		// A saved host wins; otherwise prefill from this page's hostname so a
		// phone that opened the site via this PC's LAN address defaults to it.
		const savedHost =
			typeof localStorage !== "undefined" &&
			localStorage.getItem(COMPANION_HOST_KEY) !== null
				? getCompanionHost()
				: null;
		// A saved loopback address is certainly wrong when this page itself was
		// opened over a private LAN address (a phone), so it loses then. A
		// draft host counts as unsaved, so it beats the LAN-page smart
		// default when there is no (effective) saved host: the draft was
		// typed by this user on this device. The loopback demotion applies
		// only to the saved value, never to a draft.
		const readDraft = (key: string): string | null => {
			try {
				return typeof localStorage === "undefined"
					? null
					: localStorage.getItem(key);
			} catch {
				return null;
			}
		};
		const draftHostSaved = readDraft(DRAFT_HOST_KEY);
		const savedHostDemoted =
			savedHost !== null &&
			savedHost === "127.0.0.1" &&
			isPrivateLanHost(window.location.hostname);
		if (savedHost !== null && !savedHostDemoted) {
			draftHost = savedHost;
		} else if (
			draftHostSaved !== null &&
			draftHostSaved.trim().length > 0
		) {
			draftHost = draftHostSaved;
		} else {
			draftHost =
				pageKind === "public"
					? ""
					: defaultCompanionHost(window.location.hostname);
		}
		// Port: a saved port key wins; otherwise a valid draft port; otherwise
		// the default. (getCompanionPort() alone cannot tell "saved 18923"
		// from "no port saved", so saved-ness is checked by key presence.)
		const hasSavedPort = readDraft(COMPANION_PORT_KEY) !== null;
		const draftPortSaved = readDraft(DRAFT_PORT_KEY);
		const parsedDraftPort =
			draftPortSaved !== null && /^\d+$/.test(draftPortSaved.trim())
				? Number.parseInt(draftPortSaved.trim(), 10)
				: Number.NaN;
		draftPort =
			hasSavedPort ||
			!(
				Number.isInteger(parsedDraftPort) &&
				parsedDraftPort >= 1 &&
				parsedDraftPort <= 65535
			)
				? Number.parseInt(getCompanionPort(), 10)
				: parsedDraftPort;
		// Token: saved token wins; otherwise the unsaved draft token.
		const token = getCompanionToken();
		draft = token ?? readDraft(DRAFT_TOKEN_KEY) ?? "";
		tunnelAddress = readDraft(PAIR_TUNNEL_KEY) ?? "";
		draftsLoaded = true;
		if (token) {
			status = "Companion token saved in this browser.";
			await checkConnection();
		}
		ensureCompanionStatusPolling();
	});
	function unreachableStatus(): string {
		return (
			"Companion not reachable at " +
			companionBaseUrl() +
			". Start it with stepwise-companion (curl install), bun stepwise-companion.mjs (downloaded file), or bun run companion (repo clone), or continue manually."
		);
	}
	async function checkConnection(announce = false) {
		const loadingId = announce
			? toast.loading("Checking companion...")
			: undefined;
		let connected = false;
		const address = companionBaseUrl();
		const health = await companionHealthAt(
			address,
			COMPANION_CHECK_TIMEOUT_MS,
		);
		if (health.kind === "ok") {
			originProblem = null;
			const verify = await verifyCompanionToken();
			if (
				shouldWriteCompanionStatus(companionStatus, {
					kind: mapCompanionStatusKind(
						health.kind,
						verify.kind,
						health.demoMain,
					),
					url: address,
				})
			) {
				setCompanionStatusFromChecks(
					health.kind,
					verify.kind,
					health.demoMain,
				);
			}
			if (verify.kind === "ok") {
				tokenProblem = false;
				outdatedProblem = false;
				status =
					"Companion reachable. Profiles: " +
					verify.profiles.join(", ") +
					".";
				connected = true;
			} else if (verify.kind === "origin-not-allowed") {
				tokenProblem = false;
				outdatedProblem = false;
				originProblem = {
					origin: verify.origin,
					configPath: verify.configPath,
				};
				status = "Companion refused this page origin.";
			} else if (verify.kind === "outdated") {
				tokenProblem = false;
				outdatedProblem = true;
				status =
					"Companion is running, but it is too old for token verification.";
			} else if (verify.kind === "unreachable") {
				tokenProblem = false;
				outdatedProblem = false;
				status = unreachableStatus();
			} else if (verify.kind === "no-token") {
				tokenProblem = false;
				outdatedProblem = false;
				status =
					"No token saved yet in this browser. Paste the token from your companion config file, save, then check.";
			} else {
				tokenProblem = true;
				outdatedProblem = false;
				status =
					"Companion reachable, but this token was rejected. Paste the token from your companion config file, save, and check again.";
			}
		} else if (health.kind === "origin-not-allowed") {
			if (
				shouldWriteCompanionStatus(companionStatus, {
					kind: "origin-not-allowed",
					url: address,
				})
			) {
				setCompanionStatusFromChecks(health.kind);
			}
			tokenProblem = false;
			outdatedProblem = false;
			originProblem = {
				origin: health.origin,
				configPath: health.configPath,
			};
			status = "Companion refused this page origin.";
		} else {
			if (
				shouldWriteCompanionStatus(companionStatus, {
					kind: "unreachable",
					url: address,
				})
			) {
				setCompanionStatusFromChecks(health.kind);
			}
			tokenProblem = false;
			outdatedProblem = false;
			originProblem = null;
			status = unreachableStatus();
		}
		if (announce) {
			if (loadingId !== undefined) toast.dismiss(loadingId);
			if (connected) toast.success("Companion connected.");
			else toast.error(status);
		}
	}
	function save() {
		const address = splitCompanionAddress(draftHost);
		if (address === null) {
			hostProblem =
				"Enter a valid companion address: a hostname or IPv4 address, or an http:// or https:// address such as https://your-tunnel.example. No path, query, or @.";
			toast.error(hostProblem);
			return;
		}
		hostProblem = "";
		draftHost = address.host;
		// An http origin can carry its own port. That port wins over the
		// separate field, so the saved endpoint matches what was typed.
		if (address.port !== undefined)
			draftPort = Number.parseInt(address.port, 10);
		saveCompanionToken(draft);
		saveCompanionPort(draftPort);
		saveCompanionHost(draftHost);
		// Saved values now win on load, so the drafts are redundant: clear
		// them and suppress autosave until the next user edit, or the effect
		// would immediately rewrite them from the current field values.
		draftAutosaveSuppressed = true;
		try {
			localStorage.removeItem(DRAFT_TOKEN_KEY);
			localStorage.removeItem(DRAFT_HOST_KEY);
			localStorage.removeItem(DRAFT_PORT_KEY);
		} catch {
			// Storage unavailable: there was nowhere for drafts to persist.
		}
		status =
			draft.trim().length > 0
				? "Token saved in this browser."
				: "Token cleared from this browser.";
		toast.success(status);
		onTokenSaved?.();
		void checkConnection();
	}
	async function generateQr() {
		const token = draft.trim() || getCompanionToken();
		if (!token) return;
		const tunnel = tunnelAddress.trim()
			? normalizeTunnelAddress(tunnelAddress)
			: null;
		if (tunnelAddress.trim() && !tunnel) {
			toast.error(
				"That tunnel address is not a valid HTTPS address. Paste the full https:// address your tunnel printed.",
			);
			return;
		}
		try {
			if (tunnelAddress.trim().length > 0)
				localStorage.setItem(PAIR_TUNNEL_KEY, tunnelAddress);
			else localStorage.removeItem(PAIR_TUNNEL_KEY);
		} catch {
			// Storage unavailable: the tunnel address simply will not persist.
		}
		qrBusy = true;
		try {
			const address = splitCompanionAddress(draftHost);
			const typedPort =
				address?.port !== undefined
					? Number.parseInt(address.port, 10)
					: draftPort;
			const primary = buildCompanionBaseUrl(draftHost, typedPort);
			const lanPort = primary.startsWith("https://")
				? 18923
				: Number.isInteger(typedPort) && typedPort >= 1 && typedPort <= 65535
					? typedPort
					: 18923;
			let lanAddresses: string[] = [];
			try {
				const health = await companionHealthAt(
					primary,
					COMPANION_CHECK_TIMEOUT_MS,
				);
				if (health.kind === "ok") lanAddresses = health.lanAddresses;
			} catch {
				// LAN candidates are a bonus; the primary address still pairs.
			}
			const all = [
				...new Set([
					...(tunnel ? [tunnel] : []),
					primary,
					...lanAddresses.map((ip) => "http://" + ip + ":" + lanPort),
				]),
			];
			const rank = (url: string): number =>
				url.startsWith("https://")
					? 0
					: /127\.0\.0\.1|localhost/.test(url)
						? 2
						: 1;
			const candidates = all
				.map((url, index) => ({ url, index }))
				.sort((x, y) => rank(x.url) - rank(y.url) || x.index - y.index)
				.map((entry) => entry.url);
			const text =
				window.location.origin +
				"/dashboard#pair=" +
				encodePairPayload({ t: token, a: candidates });
			qrDataUrl = await QRCode.toDataURL(text, {
				width: 280,
				margin: 2,
				errorCorrectionLevel: "M",
			});
			qrOpen = true;
		} catch {
			toast.error("Could not create the pairing QR code.");
		} finally {
			qrBusy = false;
		}
	}
</script>

<details
	open={forceOpen || undefined}
	class="group mt-4 rounded-xl border border-neutral-200 dark:border-pine-800 p-3"
>
	<summary
		class="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-neutral-300 px-4 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input text-sm"
	>
		Companion: {companionStatusPhrase(companionStatus.kind)}
		<ChevronRightIcon
			class="size-4 shrink-0 transition-transform group-open:rotate-90"
			aria-hidden="true"
		/>
	</summary>
	<p class="mt-2 text-xs text-neutral-700 dark:text-neutral-300">
		Start the companion on this machine with <span class="font-mono">
			stepwise-companion
		</span>
		(curl install),
		<span class="font-mono">bun stepwise-companion.mjs</span>
		(downloaded file), or <span class="font-mono">bun run companion</span> (repo
		clone), paste the pairing token it printed, then save. The port defaults
		to 18923; change it only if your companion config uses another port. With
		a token saved, Run and Check try the companion first and fall back to the
		app server.
	</p>
	<div class="mt-2 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
		<div class="w-full sm:w-auto sm:flex-[2]">
			<Label for="companion-token" class="mb-1 block text-xs font-medium">
				Pairing token
			</Label>
			<div class="relative">
				<Input
					id="companion-token"
					type={showToken ? "text" : "password"}
					bind:value={draft}
					oninput={() => (draftAutosaveSuppressed = false)}
					aria-label="Companion token"
					placeholder="Pairing token"
					autocomplete="off"
					autocapitalize="off"
					autocorrect="off"
					spellcheck="false"
					class="min-h-11 w-full rounded-md border-neutral-300 bg-white px-3 py-2 pr-12 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-input dark:bg-pine-800 dark:text-neutral-100"
				/>
				<Button
					variant="ghost"
					size="icon"
					type="button"
					aria-pressed={showToken}
					aria-label={showToken
						? "Hide pairing token"
						: "Show pairing token"}
					onclick={() => (showToken = !showToken)}
					class="absolute inset-y-0 right-1 my-auto min-h-11 min-w-11 text-neutral-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-200 hover-quiet"
				>
					{#if showToken}
						<EyeOffIcon class="size-4" aria-hidden="true" />
					{:else}
						<EyeIcon class="size-4" aria-hidden="true" />
					{/if}
				</Button>
			</div>
		</div>
		<div class="w-full sm:w-auto sm:flex-[1.2]">
			<Label
				for="companion-address"
				class="mb-1 block text-xs font-medium"
			>
				Companion address
			</Label>
			<Input
				id="companion-address"
				type="text"
				bind:value={draftHost}
				oninput={() => {
					hostProblem = "";
					draftAutosaveSuppressed = false;
				}}
				aria-label="Companion address"
				placeholder="127.0.0.1 or https://your-tunnel.example"
				inputmode="text"
				autocapitalize="off"
				autocomplete="off"
				spellcheck="false"
				class="min-h-11 w-full rounded-md border-neutral-300 bg-white px-3 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-input dark:bg-pine-800 dark:text-neutral-100"
			/>
		</div>
		<div class="w-full sm:w-24 sm:shrink-0">
			<Label for="companion-port" class="mb-1 block text-xs font-medium">
				Port
			</Label>
			<Input
				id="companion-port"
				type="number"
				min="1"
				max="65535"
				bind:value={draftPort}
				oninput={() => (draftAutosaveSuppressed = false)}
				disabled={httpsHost}
				aria-label="Companion port"
				inputmode="numeric"
				class="min-h-11 w-full rounded-md border-neutral-300 bg-white px-3 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-60 dark:border-input dark:bg-pine-800 dark:text-neutral-100"
			/>
			{#if httpsHost}
				<p class="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
					Port comes from the https address.
				</p>
			{/if}
		</div>
		<div class="mt-3 w-full sm:basis-full">
			<div class="flex flex-col gap-3 sm:flex-row sm:items-start">
				<div class="shrink-0">
					<Label
						for="pair-tunnel-service"
						class="mb-1 block text-xs font-medium"
					>
						Phone tunnel service
					</Label>
					<Select.Root
						type="single"
						value={qrService}
						onValueChange={(v) => {
							if (v === "tailscale" || v === "cloudflare" || v === "other")
								qrService = v;
						}}
						items={[...PAIR_TUNNEL_SERVICES]}
					>
						<Select.Trigger
							id="pair-tunnel-service"
							class="min-h-11 w-72 max-w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-input dark:bg-pine-800 dark:text-neutral-100"
						>
							<Select.Value placeholder="Tailscale Serve or Funnel" />
						</Select.Trigger>
						<Select.Content>
							{#each PAIR_TUNNEL_SERVICES as service (service.value)}<Select.Item
									value={service.value}
									label={service.label}>{service.label}</Select.Item
								>{/each}
						</Select.Content>
					</Select.Root>
				</div>
				<div class="min-w-0 flex-1">
					<Label
						for="pair-tunnel-address"
						class="mb-1 block text-xs font-medium"
					>
						Tunnel address (optional)
					</Label>
					<Input
						id="pair-tunnel-address"
						type="text"
						bind:value={tunnelAddress}
						oninput={() => (draftAutosaveSuppressed = false)}
						aria-label="Tunnel address"
						placeholder={tunnelPlaceholder}
						inputmode="url"
						autocapitalize="off"
						autocomplete="off"
						spellcheck="false"
						class="min-h-11 w-full rounded-md border-neutral-300 bg-white px-3 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-input dark:bg-pine-800 dark:text-neutral-100"
					/>
				</div>
			</div>
			<p class="mt-2 text-xs text-neutral-600 dark:text-neutral-400">
				Paste the HTTPS address from your tunnel here and it goes first in
				the QR code, so the phone pairs over the internet with nothing to
				type. Leave empty to use the Companion address above plus LAN
				addresses.
			</p>
		</div>
		<div class="flex flex-col gap-2 min-[480px]:flex-row sm:contents">
			<Button
				type="button"
				variant="default"
				onclick={save}
				class="min-h-11 w-full min-[480px]:w-auto rounded-md px-3 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
			>
				Save token
			</Button>
			<Button
				type="button"
				variant="outline"
				onclick={() => void checkConnection(true)}
				class="min-h-11 w-full min-[480px]:w-auto rounded-md border-neutral-300 bg-white px-3 py-2 hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-input dark:bg-pine-800 dark:text-neutral-100"
			>
				Check connection
			</Button>
			<Button
				type="button"
				variant="outline"
				disabled={qrBusy || (!draft.trim() && !getCompanionToken())}
				onclick={() => void generateQr()}
				class="min-h-11 w-full min-[480px]:w-auto rounded-md border-neutral-300 bg-white px-3 py-2 hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-input dark:bg-pine-800 dark:text-neutral-100"
			>
				Show phone pairing QR
			</Button>
		</div>
	</div>
	{#if qrOpen && qrDataUrl}
		<div class="mt-3">
			<img
				src={qrDataUrl}
				alt="Pairing QR code for your phone"
				class="h-[280px] w-[280px] max-w-full rounded-md border border-neutral-300 bg-white p-2 dark:border-input"
			/>
			<p class="mt-2 text-xs text-neutral-600 dark:text-neutral-400">
				Scan with your phone camera. It opens this site and pairs this
				companion automatically. The code stays valid until the token
				changes.
			</p>
			<div class="mt-2 flex flex-wrap gap-2">
				<Button
					type="button"
					variant="outline"
					onclick={() => (qrOpen = false)}
					class="min-h-11 rounded-md border-neutral-300 bg-white px-3 py-2 hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-pine-800 dark:text-neutral-100"
				>
					Hide QR
				</Button>
			</div>
		</div>
	{/if}
	<p class="mt-2 text-xs text-neutral-600 dark:text-neutral-400">
		{#if pageKind === "public"}
			This site is deployed, so the address must point at your computer, not
			this device. On the same Wi-Fi, type the LAN address the companion
			printed at startup (for example 192.168.1.20). From anywhere
			(cellular or another network), paste your HTTPS tunnel or Funnel
			address. Your browser may ask permission to reach
			it; choose Allow.
		{:else if pageKind === "lan"}
			Same Wi-Fi: this defaults to the address this page was served from.
			Use the LAN address printed by the companion at startup if the
			computer differs.
		{:else}
			Use an https address when this page is https (for example a tunnel). A
			home network address uses http.
		{/if}
	</p>
	{#if hostProblem}
		<p class="mt-2 text-xs text-amber-800 dark:text-amber-200" role="alert">
			{hostProblem}
		</p>
	{/if}
	<p
		class="mt-2 text-xs text-neutral-600 dark:text-neutral-400"
		aria-live="polite"
	>
		{status}
	</p>
	{#if outdatedProblem}
		<div
			class="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
			role="alert"
		>
			<p>
				Companion is running, but it is too old for token verification.
				Download the latest companion file or re-run the curl installer,
				then restart it.
			</p>
			<p class="mt-2">
				<a
					href="/setup/build#downloads"
					class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
				>
					Setup downloads
				</a>
			</p>
		</div>
	{/if}
	{#if tokenProblem}
		<div
			class="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
			role="alert"
		>
			<p>
				Companion reachable, but this token was rejected. Paste the
				token from your companion config file, save, and check again.
			</p>
		</div>
	{/if}
	{#if originProblem}
		<div
			class="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
			role="alert"
		>
			<p>
				This page origin was refused: <span class="font-mono break-all">
					{originProblem.origin || "(unknown origin)"}
				</span>
			</p>
			{#if originProblem.configPath}
				<p class="mt-1">
					Config file: <span class="font-mono break-all">
						{originProblem.configPath}
					</span>
				</p>
			{/if}
			<ol class="mt-2 list-decimal space-y-1 pl-5">
				<li>
					Add <span class="font-mono break-all">
						"{originProblem.origin}"
					</span>
					to <span class="font-mono">allowedOrigins</span> in that config
					file.
				</li>
				<li>Save the config file.</li>
				<li>Restart the companion.</li>
			</ol>
			<p class="mt-2">
				Add your deployed site address when the app is not on localhost.
			</p>
			<div class="mt-2 bg-paper dark:bg-surface-panel">
				<CodeBlock.Root class="rounded-xl">
					<CodeBlock.Header>
						<CodeBlock.Title>
							allowedOrigins in companion.json
						</CodeBlock.Title>
						<CodeBlock.Actions>
							<CodeBlock.CopyButton
								value={allowedOriginsSnippet}
								aria-label="Copy allowedOrigins snippet"
								class="min-h-11 min-w-11"
							/>
						</CodeBlock.Actions>
					</CodeBlock.Header>
					<CodeBlock.Content>
						<CodeBlock.Line code={allowedOriginsSnippet} />
					</CodeBlock.Content>
				</CodeBlock.Root>
			</div>
			<div class="mt-2 flex flex-wrap gap-2">
				<Button
					type="button"
					variant="outline"
					onclick={() => void copyText(window.location.origin)}
					class="min-h-11 rounded-md border-neutral-300 bg-white px-3 py-2 hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-pine-800 dark:text-neutral-100"
				>
					Copy site address
				</Button>
			</div>
			<p class="mt-2">
				<a
					href="/setup/help#troubleshooting"
					class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
				>
					Setup troubleshooting
				</a>
			</p>
		</div>
	{/if}
</details>
