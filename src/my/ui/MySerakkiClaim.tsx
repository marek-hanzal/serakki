import { ArrowDown, ArrowRight, Clock3, Sparkles } from "lucide-react";
import { useRef } from "react";
import { readWebsiteImageSourceFn } from "~/site-playground/fn/readWebsiteImageSourceFn";
import { readConfiguredOfferFn } from "~/stripe/fn/readConfiguredOfferFn";
import { readConfiguredProductStageFn } from "~/stripe/fn/readConfiguredProductStageFn";
import { canCheckoutFn } from "~/stripe/fn/canCheckoutFn";
import { readProductStageLabelFn } from "~/stripe/fn/readProductStageLabelFn";
import type { ProductStageSchema } from "~/stripe/schema/ProductStageSchema";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { LinkButton } from "~/ui/ui/LinkButton";
import { MyGameLayout } from "./MyGameLayout";

const purchaseActionClassName =
	"h-20 w-100 justify-between gap-6 rounded-raised-action px-6 text-xl font-extrabold shadow-raised-action transition-[background,transform,box-shadow] duration-180 active:translate-y-1 active:shadow-raised-action-pressed";

function SerakkiPurchaseAction({
	offer,
	stage,
	label,
	"data-action": action,
}: {
	readonly offer: readConfiguredOfferFn.Offer | undefined;
	readonly stage: ProductStageSchema.Type | undefined;
	readonly label: string;
	readonly "data-action": string;
}) {
	const available = offer !== undefined && canCheckoutFn(offer.stage);
	const unavailableLabel =
		stage === "development" ? readProductStageLabelFn(stage) : "Currently unavailable";
	const ActionIcon = available ? ArrowRight : Clock3;
	const formatter = new Intl.NumberFormat("en", {
		style: "currency",
		currency: offer?.currency ?? "eur",
	});
	return (
		<div
			className="inline-flex flex-col items-start gap-3 text-left"
			data-ui="MySerakkiOffer"
		>
			{available && offer?.stage === "early-access" ? (
				<p className="text-sm font-semibold text-accent">
					{readProductStageLabelFn(offer.stage)}
				</p>
			) : null}
			{available && offer?.discount ? (
				<p className="flex items-center gap-3 text-sm">
					<span className="rounded-lg bg-accent/12 px-3 py-1 font-semibold text-accent">
						{offer.discount.name} · −{offer.discount.percent}%
					</span>
					<s className="text-muted">{formatter.format(offer.regular / 100)}</s>
				</p>
			) : null}
			<PrimaryButton
				className={purchaseActionClassName}
				data-action={action}
				disabled={!available}
			>
				<span>{available ? label : unavailableLabel}</span>
				<span className="flex items-center gap-5">
					{!available || offer === undefined ? null : (
						<span className="text-2xl text-foreground text-shadow-[1px_2px_0_var(--color-accent-contrast)]">
							{formatter.format(offer.amount / 100)}
						</span>
					)}
					<ActionIcon className="size-6 shrink-0" />
				</span>
			</PrimaryButton>
			{offer === undefined && stage !== "development" ? (
				<p className="text-sm text-muted">Currently unavailable.</p>
			) : null}
		</div>
	);
}

/** The offer is a visual draft; present included content independently from possible future releases. */
export function MySerakkiClaim() {
	const storyRef = useRef<HTMLElement>(null);
	const offer = readConfiguredOfferFn("serakki");
	const stage = readConfiguredProductStageFn("serakki");
	const available = offer !== undefined && canCheckoutFn(offer.stage);
	const availabilityCaption = available ? "This one costs real money" : "Currently unavailable.";
	return (
		<MyGameLayout
			edition="serakki"
			contentClassName="block py-0"
		>
			<div
				className="w-full"
				data-ui="MySerakkiClaim"
			>
				<section className="flex min-h-[calc(100dvh-6rem)] flex-col">
					<div className="grid flex-1 grid-cols-[1fr_24rem] items-center gap-12 py-16">
						<div>
							<h1 className="text-6xl leading-tight font-bold tracking-tight">
								Your ideas.
								<br />
								<span className="italic text-accent">A world in motion.</span>
							</h1>
							<p className="mt-6 max-w-100 text-lg leading-relaxed text-muted">
								Turn a handful of resources into an economy of your own. Discover
								connections, build production chains and make every piece count.
							</p>
							<div className="mt-8">
								<SerakkiPurchaseAction
									offer={offer}
									stage={stage}
									label="Get Serakki"
									data-action="get serakki"
								/>
							</div>
							<p className="mt-5 text-sm text-subtle">
								{stage === "development"
									? "More trouble is brewing."
									: availabilityCaption}
							</p>
						</div>
						<div className="relative isolate grid h-100 place-items-center">
							<div className="pointer-events-none absolute inset-8 -z-1 rounded-full bg-accent/8 blur-3xl" />
							<img
								src={readWebsiteImageSourceFn("world-industrial-portal")}
								alt=""
								draggable={false}
								className="size-100 object-contain drop-shadow-artwork"
							/>
							<Sparkles
								className="absolute top-6 right-4 size-7 text-accent"
								strokeWidth={1.5}
							/>
						</div>
					</div>
					<div className="pb-10 text-center">
						<LinkButton
							className="inline-flex flex-col items-center gap-3 text-sm text-muted hover:text-accent"
							data-action="discover serakki"
							onClick={() =>
								storyRef.current?.scrollIntoView({
									behavior: "smooth",
									block: "start",
								})
							}
						>
							See what’s inside <ArrowDown className="size-5" />
						</LinkButton>
					</div>
				</section>
				<section
					ref={storyRef}
					className="pt-16 pb-12"
					data-ui="MySerakkiIncluded"
				>
					<header className="mx-auto max-w-160 text-center">
						<h2 className="text-5xl leading-tight font-bold tracking-tight">
							The full game.
							<br />
							<span className="italic text-accent">Yours from day one.</span>
						</h2>
						<p className="mx-auto mt-6 max-w-128 text-lg leading-relaxed text-muted">
							Your purchase includes the complete economy game and its base Serapack.
							A world to get absorbed in, with its own resources, recipes and
							decisions to work through.
						</p>
					</header>
					<div className="mt-16 grid grid-cols-2 items-center gap-16">
						<div className="relative isolate h-80">
							<div className="pointer-events-none absolute inset-8 -z-1 rounded-full bg-accent/8 blur-3xl" />
							<img
								src={readWebsiteImageSourceFn("world-vegetable-farm")}
								alt=""
								draggable={false}
								loading="lazy"
								className="absolute top-0 left-0 size-64 object-contain drop-shadow-artwork"
							/>
							<img
								src={readWebsiteImageSourceFn("world-food-market")}
								alt=""
								draggable={false}
								loading="lazy"
								className="absolute right-0 bottom-0 size-48 object-contain drop-shadow-artwork"
							/>
						</div>
						<div>
							<h3 className="text-3xl leading-tight font-bold tracking-tight">
								One resource.
								<br />A chain of possibilities.
							</h3>
							<p className="mt-5 text-base leading-relaxed text-muted">
								Gather materials, turn them into something useful, then put that to
								work. Arrange your board, connect production and decide what
								deserves your next investment of space and resources.
							</p>
						</div>
					</div>
					<div className="mt-12 grid grid-cols-2 items-center gap-16">
						<div className="pl-8">
							<h3 className="text-3xl leading-tight font-bold tracking-tight">
								Play your way.
								<br />
								Build your own, too.
							</h3>
							<p className="mt-5 text-base leading-relaxed text-muted">
								Studio is included. Take the same foundations and use them to create
								your own Serapacks, shaping the objects, places and interactions
								that make a game yours.
							</p>
							<p className="mt-4 text-base leading-relaxed text-muted">
								You can play Serakki in your browser or take the desktop edition
								offline. Both are part of the purchase.
							</p>
						</div>
						<div className="relative isolate grid h-80 place-items-center">
							<div className="pointer-events-none absolute inset-8 -z-1 rounded-full bg-surface-raised blur-3xl" />
							<img
								src={readWebsiteImageSourceFn("world-architect")}
								alt=""
								draggable={false}
								loading="lazy"
								className="size-72 object-contain drop-shadow-artwork"
							/>
						</div>
					</div>
				</section>
				<section
					className="mt-12 border-y border-line py-16"
					data-ui="MySerakkiFuture"
				>
					<header className="mx-auto max-w-160 text-center">
						<h2 className="text-5xl leading-tight font-bold tracking-tight">
							There’s room for more.
						</h2>
						<p className="mx-auto mt-6 max-w-128 text-lg leading-relaxed text-muted">
							Beyond the game included above, Serapacks leave room for new worlds and
							ideas. Here’s what could come next.
						</p>
					</header>
					<div className="mt-12 grid grid-cols-2 gap-16 text-center">
						<div>
							<div className="relative isolate grid h-64 place-items-center">
								<div className="pointer-events-none absolute inset-8 -z-1 rounded-full bg-accent/6 blur-3xl" />
								<img
									src={readWebsiteImageSourceFn("world-haunted-castle")}
									alt=""
									draggable={false}
									loading="lazy"
									className="size-64 object-contain drop-shadow-artwork"
								/>
							</div>
							<h3 className="mt-6 text-3xl font-bold tracking-tight">
								New worlds to step into.
							</h3>
							<p className="mt-5 text-base leading-relaxed text-muted">
								We plan to release more Serapacks. Some will be free additions;
								others will be paid DLC, purchased separately. Future releases,
								their content and their timing are not guaranteed by buying the base
								game.
							</p>
						</div>
						<div>
							<div className="relative isolate grid h-64 place-items-center">
								<div className="pointer-events-none absolute inset-8 -z-1 rounded-full bg-accent/6 blur-3xl" />
								<img
									src={readWebsiteImageSourceFn("world-workshop-portal")}
									alt=""
									draggable={false}
									loading="lazy"
									className="size-64 object-contain drop-shadow-artwork"
								/>
							</div>
							<h3 className="mt-6 text-3xl font-bold tracking-tight">
								Someone else’s what if.
							</h3>
							<p className="mt-5 text-base leading-relaxed text-muted">
								Serakki can also play community Serapacks. Those worlds come from
								other players, if and when they choose to share them. What becomes
								available depends on their creators; community content is not a
								guaranteed part of your purchase.
							</p>
						</div>
					</div>
				</section>
				<footer className="py-16 text-center">
					<h2 className="text-4xl font-bold tracking-tight">
						{available
							? "Start with a world that’s ready."
							: "Your next world is taking shape."}
					</h2>
					<p className="mx-auto mt-4 max-w-128 text-base leading-relaxed text-muted">
						The economy game, its base Serapack, Studio and desktop play. That’s what
						you’re getting with Serakki.
					</p>
					<div className="mt-8">
						<SerakkiPurchaseAction
							offer={offer}
							stage={stage}
							label="Make it yours"
							data-action="get full serakki game"
						/>
					</div>
				</footer>
			</div>
		</MyGameLayout>
	);
}
