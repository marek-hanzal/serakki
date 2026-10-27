import { Scrollable } from "~/ui/ui/Scrollable";
import { getRouteApi, useRouter, useRouterState } from "@tanstack/react-router";
import { Effect } from "effect";
import { resolveAuthReturnFx } from "~/authentication/fx/resolveAuthReturnFx";
import { ArrowRight, Check, Sparkle, Sparkles } from "lucide-react";
import { companion, kit, lantern, portal } from "virtual:registration-artwork";
import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";
import { Canvas } from "~/ui/ui/Canvas";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import "~/site-artwork/style/artwork-image.css";
import { PlaytestNotice } from "~/playtest/ui/PlaytestNotice";
import { useMyVisitNavigation } from "./useMyVisitNavigation";

function MyWelcomeContinue() {
	const navigation = useMyVisitNavigation();
	const router = useRouter();
	const search = getRouteApi("/my/welcome").useSearch();
	const continueHref = Effect.runSync(
		resolveAuthReturnFx({
			router,
			value: search.return,
			origins: [
				window.location.origin,
			],
			fallback: new URL(
				router.buildLocation({
					to: "/my/hub",
				}).href,
				window.location.origin,
			).href,
		}),
	);
	return (
		<PrimaryButtonLink
			className="h-16 w-72 justify-between rounded-raised-action px-6 text-xl font-extrabold shadow-raised-action transition-[background,transform,box-shadow] duration-180 active:translate-y-1 active:shadow-raised-action-pressed"
			data-action="continue to app"
			to={continueHref}
			preload={false}
			disabled={navigation.blocked}
			onClick={(event) => {
				if (!navigation.readAdmittedFn()) event.preventDefault();
			}}
		>
			Continue <ArrowRight className="size-6 shrink-0" />
		</PrimaryButtonLink>
	);
}

/** Completion belongs to route admission; this hidden Hub page only welcomes the settled account. */
export function MyWelcome() {
	// Rebind Continue only after a native visit settles, including a changed return on this route.
	const visit = useRouterState({
		select: (state) => state.resolvedLocation?.state.__TSR_key,
	});
	return (
		<Canvas>
			<Scrollable
				className="relative isolate flex size-full flex-col font-[Avenir_Next,Avenir,Segoe_UI,sans-serif]"
				data-ui="MyWelcome"
			>
				{/* @PLAYTEST Remove this account-page banner when the phase closes. */}
				<PlaytestNotice />
				<div className="m-auto w-304 shrink-0 px-12 py-9">
					<header className="flex items-center px-4">
						<div className="flex items-start gap-1.5 text-[28px] font-bold tracking-[-0.055em]">
							Serakki <Sparkle className="mt-1 size-4 fill-current text-accent" />
						</div>
					</header>
					<main className="grid min-h-145 grid-cols-[600px_1fr] items-center gap-12">
						<div
							className="pointer-events-none relative isolate h-145 select-none"
							data-ui="MyWelcomeWorld"
						>
							<div className="absolute inset-10 -z-1 rounded-full bg-accent/8 blur-3xl" />
							<ArtworkImage
								className="absolute top-3 left-10 size-125 -rotate-6 object-contain drop-shadow-2xl"
								src={portal}
								width="512"
								height="512"
								fetchPriority="high"
								alt=""
							/>
							<ArtworkImage
								className="absolute top-5 right-0 size-27 rotate-14 object-contain drop-shadow-artwork"
								src={lantern}
								width="512"
								height="512"
								alt=""
							/>
							<ArtworkImage
								className="absolute bottom-8 left-0 size-40 -rotate-12 object-contain drop-shadow-artwork"
								src={kit}
								width="512"
								height="512"
								alt=""
							/>
							<ArtworkImage
								className="absolute right-1 bottom-0 size-55 rotate-6 object-contain drop-shadow-artwork"
								src={companion}
								width="512"
								height="512"
								alt=""
							/>
							<Sparkle className="absolute top-20 left-3 size-9 -rotate-12 text-accent" />
							<Sparkle className="absolute top-61 right-1 size-6 rotate-12 fill-current text-foreground/70" />
							<div className="absolute bottom-7 left-48 -rotate-6 border-b border-accent/40 pb-1 text-lg font-medium italic text-muted">
								Good to have you here.
							</div>
						</div>
						<section className="pb-6">
							<div className="mb-6 flex items-center gap-2.5 text-xs font-semibold tracking-[0.14em] text-muted uppercase">
								<span className="grid size-6 place-items-center rounded-full bg-accent/15 text-accent">
									<Check
										className="size-3.5"
										strokeWidth={2.5}
									/>
								</span>
								You're all set
							</div>
							<h1 className="m-0 text-[76px] leading-[1.02] font-bold tracking-[-0.065em]">
								Welcome to
								<br />
								<em className="inline-block -rotate-3 text-[94px] text-accent">
									Serakki.
								</em>
							</h1>
							<p className="mt-8 mb-3 text-[23px] font-semibold tracking-[-0.025em]">
								Make yourself at home.
							</p>
							<p className="m-0 max-w-100 text-base leading-[1.8] text-muted">
								Your email is confirmed and your account is ready. There’s a whole
								world to explore.
							</p>
							<div className="mt-8">
								<MyWelcomeContinue key={visit} />
							</div>
						</section>
					</main>
					<footer className="mx-4 mt-7 flex items-center justify-end border-t border-line/65 pt-5 text-xs text-subtle">
						<span className="flex items-center gap-2 text-muted">
							Your next <em className="text-accent">what if?</em>
							<Sparkles className="size-3.5 text-accent" />
						</span>
					</footer>
				</div>
			</Scrollable>
		</Canvas>
	);
}
