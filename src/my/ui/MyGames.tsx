import { Scrollable } from "~/ui/ui/Scrollable";
import { ArrowRight, Sparkle, Sparkles } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Canvas } from "~/ui/ui/Canvas";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { MyStudioArtwork } from "./MyStudioArtwork";
import { PlaytestNotice } from "~/playtest/ui/PlaytestNotice";
import { useMyVisitNavigation } from "./useMyVisitNavigation";

const entryActionClassName =
	"mt-8 inline-flex h-16 w-full max-w-66 shrink-0 items-center justify-between rounded-raised-action bg-accent px-6 text-xl font-[number:var(--ak-primary-action-font-weight)] text-primary-action-foreground text-shadow-primary-action shadow-raised-action transition-[background-color,translate,box-shadow] duration-180 group-hover/entry:bg-accent-hover group-active/entry:translate-y-1 group-active/entry:shadow-raised-action-pressed";

const entryCardClassName =
	"group/entry relative isolate flex w-full cursor-pointer flex-col items-center rounded-2xl px-8 py-6 text-center text-foreground transition-[background-color,scale,box-shadow] duration-200 ease-out hover:z-10 hover:scale-[1.02] hover:bg-surface-raised/60 hover:shadow-xl data-[ui-disabled=true]:cursor-not-allowed data-[ui-disabled=true]:opacity-60";

const entrySectionClassName = "flex min-w-0 px-4";

/** Product and Studio entries project the same admitted grants without another account read. */
export function MyGames({
	hasMini,
	hasSerakki,
	hasStudio,
}: {
	readonly hasMini: boolean;
	readonly hasSerakki: boolean;
	readonly hasStudio: boolean;
}) {
	const navigation = useMyVisitNavigation();
	return (
		<Canvas>
			<Scrollable
				as="main"
				className="group/games relative isolate flex size-full flex-col bg-[var(--ak-studio-background)] font-[Avenir_Next,Avenir,Segoe_UI,sans-serif]"
				{...readDataUiFn({
					dataUi: "MyGames",
					state: {
						studio: hasStudio,
					},
				})}
			>
				{/* @PLAYTEST Remove this account-page banner when the phase closes. */}
				<PlaytestNotice />
				<div className="m-auto w-264 shrink-0 px-12 py-16 group-data-[ui-studio=true]/games:w-304">
					<div className="w-full">
						<header className="mb-16 text-center">
							<p className="mb-3 text-xs font-semibold uppercase tracking-[0.24em] text-muted">
								Follow your curiosity
							</p>
							<h1 className="text-4xl font-bold tracking-tight">
								Find your next what if.
							</h1>
						</header>
						<div className="grid grid-cols-2 divide-x divide-line group-data-[ui-studio=true]/games:grid-cols-3">
							<section
								className={entrySectionClassName}
								data-ui="MyGamesMini"
							>
								<Link
									className={entryCardClassName}
									data-action={hasMini ? "open mini home" : "get mini"}
									to={hasMini ? "/my/mini/home" : "/my/mini/claim"}
									preload={false}
									{...readDataUiFn({
										dataUi: "MyGamesEntry",
										state: {
											disabled: navigation.blocked,
										},
									})}
									onClick={(event) => {
										if (!navigation.readAdmittedFn()) event.preventDefault();
									}}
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
									<p className="max-w-72 flex-1 text-base leading-relaxed text-muted">
										A compact, self-contained adventure game built on the
										foundations of Serakki.
									</p>
									<span className={entryActionClassName}>
										{hasMini ? "Explore Mini" : "Make it yours"}
										<ArrowRight className="size-6 shrink-0" />
									</span>
								</Link>
							</section>
							<section
								className={entrySectionClassName}
								data-ui="MyGamesSerakki"
							>
								<Link
									className={entryCardClassName}
									data-action={
										hasSerakki ? "open serakki home" : "discover serakki"
									}
									to={hasSerakki ? "/my/serakki/home" : "/my/serakki/claim"}
									preload={false}
									{...readDataUiFn({
										dataUi: "MyGamesEntry",
										state: {
											disabled: navigation.blocked,
										},
									})}
									onClick={(event) => {
										if (!navigation.readAdmittedFn()) event.preventDefault();
									}}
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
									<p className="max-w-72 flex-1 text-base leading-relaxed text-muted">
										Explore the full game and its Serapacks. Find a world that
										sparks your curiosity.
									</p>
									<span className={entryActionClassName}>
										{hasSerakki ? "Explore Serakki" : "Discover"}
										<ArrowRight className="size-6 shrink-0" />
									</span>
								</Link>
							</section>
							{hasStudio ? (
								<section
									className={entrySectionClassName}
									data-ui="MyGamesStudio"
								>
									<Link
										className={entryCardClassName}
										data-action="open studio"
										to="/my/studio/home"
										preload={false}
										{...readDataUiFn({
											dataUi: "MyGamesEntry",
											state: {
												disabled: navigation.blocked,
											},
										})}
										onClick={(event) => {
											if (!navigation.readAdmittedFn())
												event.preventDefault();
										}}
									>
										<MyStudioArtwork />
										<p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-accent">
											Your worlds. Your rules.
										</p>
										<p className="max-w-72 flex-1 text-base leading-relaxed text-muted">
											Make creatures, objects and worlds. Decide what happens
											when they meet.
										</p>
										<span className={entryActionClassName}>
											Open Studio <ArrowRight className="size-6 shrink-0" />
										</span>
									</Link>
								</section>
							) : null}
						</div>
					</div>
				</div>
			</Scrollable>
		</Canvas>
	);
}
