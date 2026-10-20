import { ArrowRight, Sparkle, Sparkles } from "lucide-react";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { Canvas } from "~/ui/ui/Canvas";
import { readConfiguredOfferFn } from "~/stripe/fn/readConfiguredOfferFn";
import { readConfiguredProductStageFn } from "~/stripe/fn/readConfiguredProductStageFn";
import { readProductStageLabelFn } from "~/stripe/fn/readProductStageLabelFn";

const entryActionClassName =
	"mt-8 h-16 w-66 justify-between rounded-raised-action bg-accent px-6 text-xl font-extrabold shadow-raised-action transition-[background,transform,box-shadow] duration-180 active:translate-y-1 active:shadow-raised-action-pressed";

/** Both editions project the route's admitted runtime access without another account read. */
export function MyGames({
	hasMini,
	hasSerakki,
}: {
	readonly hasMini: boolean;
	readonly hasSerakki: boolean;
}) {
	const offer = readConfiguredOfferFn("serakki");
	const stage = readConfiguredProductStageFn("serakki");
	const offeredStage = stage === "development" ? stage : offer?.stage;
	const stageLabel =
		offeredStage === undefined
			? "Currently unavailable"
			: readProductStageLabelFn(offeredStage);
	const offerCaption = offer?.stage === "released" ? "Bring your own coins" : stageLabel;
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
									<Sparkle className="absolute top-4 left-9 size-7.5 -rotate-12 text-accent/65" />
									<Sparkle className="absolute right-7 bottom-8 size-5 rotate-12 fill-current text-accent/45" />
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
									data-action={hasMini ? "open mini home" : "get mini"}
									to={hasMini ? "/my/mini/home" : "/my/mini/claim"}
									preload={false}
								>
									{hasMini ? "My Games" : "Make it yours"}
									<ArrowRight className="size-6 shrink-0" />
								</PrimaryButtonLink>
								<p className="mt-5 text-sm text-subtle">Your welcome gift</p>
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
									<Sparkle className="absolute bottom-8 left-10 size-5 text-muted/60" />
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
									data-action={
										hasSerakki ? "open serakki home" : "discover serakki"
									}
									to={hasSerakki ? "/my/serakki/home" : "/my/serakki/claim"}
									preload={false}
								>
									{hasSerakki ? "My Games" : "Discover"}
									<ArrowRight className="size-6 shrink-0" />
								</PrimaryButtonLink>
								<p className="mt-5 text-sm text-subtle">
									{hasSerakki ? "Your next world is ready" : offerCaption}
								</p>
							</section>
						</div>
					</div>
				</div>
			</main>
		</Canvas>
	);
}
