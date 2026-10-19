import { ArrowRight, Sparkles } from "lucide-react";
import { PrimaryButtonLink } from "~/ui/ui/Button";
import { Canvas } from "~/ui/ui/Canvas";

const entryActionClassName =
	"mt-8 h-16 w-66 justify-between rounded-raised-action bg-accent px-6 text-xl font-extrabold shadow-raised-action transition-[background,transform,box-shadow] duration-180 active:translate-y-1 active:shadow-raised-action-pressed";

/** Mini projects admitted access; Serakki's offer route owns its access redirect. */
export function MyGames({ hasMini }: { readonly hasMini: boolean }) {
	return (
		<Canvas>
			<main
				className="relative isolate flex size-full flex-col overflow-auto bg-[var(--ak-editor-background)] font-[Avenir_Next,Avenir,Segoe_UI,sans-serif]"
				data-ui="MyGames"
			>
				<div className="m-auto min-w-264 shrink-0 px-12 py-16">
					<div className="w-240">
						<header className="mb-16 text-center">
							<p className="mb-3 text-xs font-semibold uppercase tracking-[0.24em] text-muted">
								Follow your curiosity
							</p>
							<h1 className="text-4xl font-bold tracking-tight">
								Find your next what if.
							</h1>
						</header>
						<div className="grid grid-cols-2 divide-x divide-line">
							<section
								className="relative flex flex-col items-center px-12 text-center"
								data-ui="MyGamesMini"
							>
								<div className="pointer-events-none absolute top-6 -z-1 size-64 rounded-full bg-accent/8 blur-3xl" />
								<div className="relative flex h-64 w-full flex-col items-center justify-center">
									<span className="absolute top-4 left-9 -rotate-12 text-3xl text-accent/65">
										✧
									</span>
									<span className="absolute right-7 bottom-8 rotate-12 text-xl text-accent/45">
										✦
									</span>
									<p className="mb-2 text-xl font-bold tracking-[-0.06em]">
										Serakki
									</p>
									<h2 className="-rotate-6 text-[104px] leading-none font-bold italic tracking-[-0.07em] text-accent">
										Mini.
									</h2>
								</div>
								<p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-accent">
									A world of its own.
								</p>
								<p className="max-w-72 text-base leading-relaxed text-muted">
									A compact, self-contained adventure game built on the
									foundations of Serakki.
								</p>
								<PrimaryButtonLink
									className={entryActionClassName}
									data-action={hasMini ? "open mini serapacks" : "get mini"}
									to={hasMini ? "/my/mini/serapacks" : "/my/mini/claim"}
									preload={false}
								>
									{hasMini ? "My Games" : "Make it yours"}
									<ArrowRight className="size-6 shrink-0" />
								</PrimaryButtonLink>
								<p className="mt-5 text-sm text-subtle">This one is on me</p>
							</section>
							<section
								className="relative flex flex-col items-center px-12 text-center"
								data-ui="MyGamesSerakki"
							>
								<div className="pointer-events-none absolute top-6 -z-1 size-72 rounded-full bg-surface-raised/80 blur-3xl" />
								<div className="relative flex h-64 w-full items-center justify-center">
									<Sparkles
										className="absolute top-5 right-10 size-7 -rotate-12 text-accent"
										strokeWidth={1.5}
									/>
									<span className="absolute bottom-8 left-10 text-xl text-muted/60">
										✧
									</span>
									<h2 className="text-[72px] leading-none font-bold tracking-[-0.07em]">
										Serakki<span className="text-accent">.</span>
									</h2>
								</div>
								<p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-accent">
									More worlds. More possibilities.
								</p>
								<p className="max-w-72 text-base leading-relaxed text-muted">
									Explore the full game and its Serapacks. Find a world that
									sparks your curiosity.
								</p>
								<PrimaryButtonLink
									className={entryActionClassName}
									data-action="discover serakki"
									to="/my/serakki/claim"
									preload={false}
								>
									Discover
									<ArrowRight className="size-6 shrink-0" />
								</PrimaryButtonLink>
								<p className="mt-5 text-sm text-subtle">Bring your own coins</p>
							</section>
						</div>
					</div>
				</div>
			</main>
		</Canvas>
	);
}
