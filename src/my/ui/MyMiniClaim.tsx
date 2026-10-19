import { ArrowDown, ArrowRight, MousePointer2, Sparkle, Sparkles } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Effect } from "effect";
import { EntitlementError } from "~/entitlement/error/EntitlementError";
import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";
import { PrimaryButton } from "~/ui/ui/Button";
import { LinkButton } from "~/ui/ui/LinkButton";
import type { MyCatalog } from "../service/MyCatalog";
import { MyMiniClaimProgress } from "./MyMiniClaimProgress";
import { MyGameLayout } from "./MyGameLayout";
import {
	readConfiguredOfferFn,
	readConfiguredProductStageFn,
} from "~/stripe/config/configuredOffers";
import { canCheckoutFn } from "~/stripe/fn/canCheckoutFn";
import { readProductStageLabelFn } from "~/stripe/fn/readProductStageLabelFn";

const claimActionClassName =
	"h-16 justify-between rounded-raised-action bg-accent px-6 text-xl font-extrabold shadow-raised-action transition-[background,transform,box-shadow] duration-180 active:translate-y-1 active:shadow-raised-action-pressed";

/** The invitation stays static; an explicit acceptance mounts the existing zero-price Checkout owner. */
export function MyMiniClaim({
	catalog,
	onClaimedFn,
}: {
	readonly catalog: MyCatalog;
	readonly onClaimedFn: () => void;
}) {
	const storyRef = useRef<HTMLElement>(null);
	const offer = readConfiguredOfferFn("serakki-mini");
	const stage = readConfiguredProductStageFn("serakki-mini");
	const available = offer !== undefined && canCheckoutFn(offer.stage);
	const unavailableLabel =
		stage === "development" ? readProductStageLabelFn(stage) : "Currently unavailable";
	const [claim, setClaimFn] = useState<{
		readonly origin: "hero" | "footer";
		readonly attempt: number;
	}>();
	const retryClaimFn = () =>
		setClaimFn((current) =>
			current === undefined
				? undefined
				: {
						...current,
						attempt: current.attempt + 1,
					},
		);
	const completeClaimFx = useMemo(
		() =>
			catalog.readEntitlementsFx.pipe(
				Effect.flatMap((grants) =>
					grants.some(({ feature }) => feature === "mini")
						? Effect.sync(onClaimedFn)
						: Effect.fail(
								new EntitlementError({
									reason: "unavailable",
								}),
							),
				),
			),
		[
			catalog,
			onClaimedFn,
		],
	);
	return (
		<MyGameLayout
			edition="mini"
			contentClassName="block py-0"
		>
			<div
				className="w-full"
				data-ui="MyMiniClaim"
			>
				<section className="flex min-h-[calc(100dvh-6rem)] flex-col">
					<div className="grid flex-1 grid-cols-[1fr_20rem] content-center items-center gap-x-20 gap-y-6 py-16">
						<div>
							<h1 className="max-w-120 text-6xl leading-tight font-bold tracking-tight">
								An adventure.
								<br />
								All yours.
							</h1>
							<p className="mt-6 max-w-100 text-lg leading-relaxed text-muted">
								Meet Serakki through a compact, self-contained journey built around
								exploration, lore and hands-on surprises.
							</p>
							<PrimaryButton
								className={`mt-8 w-66 ${claimActionClassName}`}
								data-action="claim mini"
								disabled={!available || claim !== undefined}
								onClick={() =>
									setClaimFn({
										origin: "hero",
										attempt: 0,
									})
								}
							>
								{available ? "Claim Mini" : unavailableLabel}{" "}
								<ArrowRight className="size-6 shrink-0" />
							</PrimaryButton>
							<p className="mt-5 text-sm text-subtle">Your welcome gift</p>
						</div>
						<div className="relative isolate flex h-80 flex-col items-center justify-center">
							<div className="pointer-events-none absolute inset-0 -z-1 rounded-full bg-accent/10 blur-3xl" />
							<Sparkles
								className="absolute top-3 right-5 size-7 text-accent"
								strokeWidth={1.5}
							/>
							<p className="text-2xl font-bold tracking-[-0.06em]">Serakki</p>
							<p className="-rotate-6 text-[120px] leading-none font-bold italic tracking-[-0.07em] text-accent">
								Mini.
							</p>
							<Sparkle className="absolute bottom-8 left-5 size-7.5 text-accent/60" />
						</div>
						<div className="col-start-1 h-44">
							{claim?.origin === "hero" ? (
								<MyMiniClaimProgress
									key={claim.attempt}
									catalog={catalog}
									onCompleteFx={completeClaimFx}
									onRetryFn={retryClaimFn}
								/>
							) : null}
						</div>
					</div>
					<div className="pb-10 text-center">
						<LinkButton
							className="inline-flex flex-col items-center gap-3 text-sm text-muted hover:text-accent"
							data-action="discover mini adventure"
							onClick={() =>
								storyRef.current?.scrollIntoView({
									behavior: "smooth",
									block: "start",
								})
							}
						>
							Step inside <ArrowDown className="size-5" />
						</LinkButton>
					</div>
				</section>
				<section
					ref={storyRef}
					className="pt-16 pb-12"
					data-ui="MyMiniStory"
				>
					<header className="mx-auto max-w-160 text-center">
						<h2 className="text-5xl leading-tight font-bold tracking-tight">
							A taste of Serakki.
							<br />
							<span className="italic text-accent">A whole adventure.</span>
						</h2>
						<p className="mx-auto mt-6 max-w-128 text-lg leading-relaxed text-muted">
							Mini has a beginning, an ending, and plenty to uncover in between. A
							complete experience that introduces you to the possibilities of Serakki.
						</p>
					</header>
					<div className="mt-16 grid grid-cols-2 items-center gap-16">
						<div className="relative isolate grid h-80 place-items-center">
							<div className="pointer-events-none absolute inset-8 -z-1 rounded-full bg-accent/8 blur-3xl" />
							<img
								src={readWebsiteImageSourceFn("world-homeland-portal")}
								alt=""
								draggable={false}
								loading="lazy"
								className="size-80 object-contain drop-shadow-artwork"
							/>
						</div>
						<div>
							<h3 className="text-3xl leading-tight font-bold tracking-tight">
								Take the
								<br />
								scenic route.
							</h3>
							<p className="mt-5 text-base leading-relaxed text-muted">
								Wander between places, poke around unfamiliar corners and follow
								whatever catches your eye. Exploring is part of the fun.
							</p>
						</div>
					</div>
					<div className="mt-12 grid grid-cols-2 items-center gap-16">
						<div className="pl-8">
							<h3 className="text-3xl leading-tight font-bold tracking-tight">
								Look beneath
								<br />
								the surface.
							</h3>
							<p className="mt-5 text-base leading-relaxed text-muted">
								Objects and locations carry pieces of the story. Follow those
								fragments and find out how they fit together.
							</p>
						</div>
						<div className="relative isolate h-80">
							<div className="pointer-events-none absolute inset-8 -z-1 rounded-full bg-surface-raised blur-3xl" />
							<img
								src={readWebsiteImageSourceFn("world-house")}
								alt=""
								draggable={false}
								loading="lazy"
								className="absolute top-2 left-6 size-68 object-contain drop-shadow-artwork"
							/>
							<img
								src={readWebsiteImageSourceFn("world-lantern")}
								alt=""
								draggable={false}
								loading="lazy"
								className="absolute right-4 bottom-2 size-32 -rotate-12 object-contain drop-shadow-artwork"
							/>
						</div>
					</div>
					<div className="mt-12 grid grid-cols-2 items-center gap-16">
						<div className="relative isolate h-80">
							<div className="pointer-events-none absolute inset-8 -z-1 rounded-full bg-accent/8 blur-3xl" />
							<img
								src={readWebsiteImageSourceFn("world-beagle")}
								alt=""
								draggable={false}
								loading="lazy"
								className="absolute top-5 left-6 size-64 object-contain drop-shadow-artwork"
							/>
							<MousePointer2
								className="absolute right-14 bottom-10 size-10 -rotate-12 fill-accent text-accent-contrast"
								strokeWidth={1.5}
							/>
							<Sparkles
								className="absolute top-10 right-10 size-7 text-accent"
								strokeWidth={1.5}
							/>
						</div>
						<div>
							<h3 className="text-3xl leading-tight font-bold tracking-tight">
								Try the
								<br />
								unexpected.
							</h3>
							<p className="mt-5 text-base leading-relaxed text-muted">
								Combine what you find, interact with your surroundings and test a
								hunch. Progress comes from what you do, as much as where you go.
							</p>
						</div>
					</div>
					<footer className="mt-16 border-t border-line pt-16 pb-8 text-center">
						<h2 className="text-4xl font-bold tracking-tight">
							Your next discovery starts here.
						</h2>
						<p className="mt-4 text-base text-muted">
							Add Serakki Mini to your games and see where it takes you.
						</p>
						<PrimaryButton
							className={`mt-8 w-84 ${claimActionClassName}`}
							data-action="accept mini adventure"
							disabled={!available || claim !== undefined}
							onClick={() =>
								setClaimFn({
									origin: "footer",
									attempt: 0,
								})
							}
						>
							{available ? "Claim your adventure" : unavailableLabel}{" "}
							<ArrowRight className="size-6 shrink-0" />
						</PrimaryButton>
						<div className="mx-auto mt-6 h-44 max-w-100">
							{claim?.origin === "footer" ? (
								<MyMiniClaimProgress
									key={claim.attempt}
									catalog={catalog}
									onCompleteFx={completeClaimFx}
									onRetryFn={retryClaimFn}
								/>
							) : null}
						</div>
					</footer>
				</section>
			</div>
		</MyGameLayout>
	);
}
