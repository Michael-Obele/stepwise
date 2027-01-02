<script lang="ts">
	import favicon from '#lib/assets/favicon.svg';

	let { tracks }: { tracks: Array<{ id: string; title: string }> } = $props();
	const year = new Date().getFullYear();
</script>

<footer class="border-t border-map-line bg-map-page text-map-ink">
	<div class="mx-auto w-full max-w-[1240px] px-4 py-10 sm:px-6 sm:py-12">
		<div class="grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr] lg:gap-8">
			<div class="min-w-0">
				<a
					href="/"
					class="inline-flex min-h-11 items-center gap-2.5 rounded-md text-[17px] font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-map-page focus-visible:outline-none"
				>
					<img src={favicon} alt="" aria-hidden="true" class="size-6 shrink-0" />
					Stepwise
				</a>
				<p class="mt-3 max-w-[270px] text-sm leading-relaxed text-map-soft">
					Learn by predicting what code does. Code runs on your machine.
				</p>
			</div>

			<nav aria-label="Learn">
				<h2 class="font-mono text-xs font-normal tracking-[0.06em] text-map-soft uppercase">
					Learn
				</h2>
				<ul class="mt-2 flex flex-col">
					{#each tracks as track (track.id)}
						<li>
							<a
								href={'/' + track.id}
								class="inline-flex min-h-11 items-center rounded-md text-sm text-map-muted transition-colors duration-150 hover:text-map-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-map-page focus-visible:outline-none"
							>
								{track.title}
							</a>
						</li>
					{/each}
					<li>
						<a
							href="/#any-language"
							class="inline-flex min-h-11 items-center rounded-md text-sm text-map-muted transition-colors duration-150 hover:text-map-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-map-page focus-visible:outline-none"
						>
							Any language pack
						</a>
					</li>
				</ul>
			</nav>

			<nav aria-label="Resources">
				<h2 class="font-mono text-xs font-normal tracking-[0.06em] text-map-soft uppercase">
					Resources
				</h2>
				<ul class="mt-2 flex flex-col">
					<li>
						<a
							href="/setup"
							class="inline-flex min-h-11 items-center rounded-md text-sm text-map-muted transition-colors duration-150 hover:text-map-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-map-page focus-visible:outline-none"
						>
							Setup
						</a>
					</li>
					<li>
						<a
							href="/lesson-types"
							class="inline-flex min-h-11 items-center rounded-md text-sm text-map-muted transition-colors duration-150 hover:text-map-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-map-page focus-visible:outline-none"
						>
							Lesson types
						</a>
					</li>
					<li>
						<a
							href="/dashboard"
							class="inline-flex min-h-11 items-center rounded-md text-sm text-map-muted transition-colors duration-150 hover:text-map-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-map-page focus-visible:outline-none"
						>
							Dashboard
						</a>
					</li>
					<li>
						<a
							href="/about"
							class="inline-flex min-h-11 items-center rounded-md text-sm text-map-muted transition-colors duration-150 hover:text-map-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-map-page focus-visible:outline-none"
						>
							About
						</a>
					</li>
					<li>
						<a
							href="https://github.com/Michael-Obele/stepwise"
							target="_blank"
							rel="noreferrer"
							class="inline-flex min-h-11 items-center rounded-md text-sm text-map-muted transition-colors duration-150 hover:text-map-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-map-page focus-visible:outline-none"
						>
							GitHub repo
						</a>
					</li>
					<li>
						<a
							href="/llms.txt"
							class="inline-flex min-h-11 items-center rounded-md text-sm text-map-muted transition-colors duration-150 hover:text-map-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-map-page focus-visible:outline-none"
						>
							For AI tools (llms.txt)
						</a>
					</li>
				</ul>
			</nav>

			<nav aria-label="Downloads">
				<h2 class="font-mono text-xs font-normal tracking-[0.06em] text-map-soft uppercase">
					Downloads
				</h2>
				<ul class="mt-2 flex flex-col">
					<li>
						<a
							href="/downloads/stepwise-companion.mjs"
							download
							class="inline-flex min-h-11 items-center rounded-md text-sm text-map-muted transition-colors duration-150 hover:text-map-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-map-page focus-visible:outline-none"
						>
							Companion file
						</a>
					</li>
					<li>
						<a
							href="/build-curriculum-skill.md"
							download
							class="inline-flex min-h-11 items-center rounded-md text-sm text-map-muted transition-colors duration-150 hover:text-map-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-map-page focus-visible:outline-none"
						>
							Build curriculum skill
						</a>
					</li>
					<li>
						<a
							href="/prompts/build-stepwise-pack.md"
							download
							class="inline-flex min-h-11 items-center rounded-md text-sm text-map-muted transition-colors duration-150 hover:text-map-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-map-page focus-visible:outline-none"
						>
							Build a pack prompt
						</a>
					</li>
				</ul>
			</nav>
		</div>

		<div
			class="mt-7 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-map-hair pt-4 text-xs text-map-soft"
		>
			<p>Progress stays in your browser.</p>
			<p class="sm:ml-auto">Copyright {year} Stepwise contributors.</p>
		</div>
	</div>
</footer>
