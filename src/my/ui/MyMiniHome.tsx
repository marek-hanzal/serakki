import { ArrowRight, ArrowUpRight, MessagesSquare } from "lucide-react";
import { DesktopDownloads } from "~/desktop-download/ui/DesktopDownloads";
import { siteIdentity } from "~/site-head/config/siteIdentity";
import { ArtworkCardLink } from "~/ui/ui/ArtworkCardLink";
import { MyGameLayout } from "./MyGameLayout";
import { MyMiniGameCard } from "./MyMiniGameCard";
import {
	readConfiguredOfferFn,
	readConfiguredProductStageFn,
} from "~/stripe/config/configuredOffers";
import { readProductStageLabelFn } from "~/stripe/fn/readProductStageLabelFn";

/** The handwritten Mini entry selects its exact Game; downloads retain fresh server admission. */
export function MyMiniHome({
	hasSerakki,
	hasDesktopAccess,
}: {
	readonly hasSerakki: boolean;
	readonly hasDesktopAccess: boolean;
}) {
	const offer = readConfiguredOfferFn("serakki");
	const stage = readConfiguredProductStageFn("serakki");
	const offeredStage = stage === "development" ? stage : offer?.stage;
	const stageLabel =
		offeredStage === undefined
			? "Currently unavailable"
			: readProductStageLabelFn(offeredStage);
	const offerCaption = offer?.stage === "released" ? "See what’s inside" : stageLabel;
	return (
		<MyGameLayout
			edition="mini"
			contentClassName="block py-12"
		>
			<div
				className="w-full"
				data-ui="MyMiniHome"
			>
				<header className="mb-8">
					<h1 className="text-5xl font-bold tracking-tight">
						Make yourself{" "}
						<span className="inline-block rounded-2xl bg-accent/10 px-3 py-1 italic text-accent">
							at home.
						</span>
					</h1>
				</header>
				<div className="grid grid-cols-3 gap-5">
					<MyMiniGameCard />
					<ArtworkCardLink
						data-action={hasSerakki ? "open serakki home" : "get serakki"}
						to={hasSerakki ? "/my/serakki/home" : "/my/serakki/claim"}
						preload={false}
						className="hover:border-accent"
						label={hasSerakki ? "Your Serakki games" : "Go further"}
						description={hasSerakki ? "Your next world is ready." : offerCaption}
						artwork={
							<span className="relative isolate grid h-48 w-full place-items-center">
								<span className="pointer-events-none absolute inset-6 -z-1 rounded-full bg-accent/8 blur-2xl" />
								<span className="text-4xl font-bold tracking-[-0.07em]">
									Serakki<span className="text-accent">.</span>
								</span>
							</span>
						}
						details={<ArrowRight className="mb-1 size-5 shrink-0 text-accent" />}
					/>
					<ArtworkCardLink
						data-action="join serakki discord"
						to={siteIdentity.discord}
						target="_blank"
						rel="noopener noreferrer"
						preload={false}
						className="hover:border-accent"
						label="Discord"
						description="Ideas, questions and discoveries."
						artwork={
							<span className="relative isolate grid h-48 w-full place-items-center text-muted group-hover:text-accent">
								<span className="pointer-events-none absolute inset-8 -z-1 rounded-full bg-accent/8 blur-2xl" />
								<MessagesSquare
									className="size-20"
									strokeWidth={1.25}
								/>
							</span>
						}
						details={<ArrowUpRight className="mb-1 size-5 shrink-0 text-accent" />}
					/>
				</div>
				{hasDesktopAccess ? (
					<section
						className="mt-12 border-t border-line pt-8"
						data-ui="MyMiniDownloads"
					>
						<DesktopDownloads edition="mini" />
					</section>
				) : null}
			</div>
		</MyGameLayout>
	);
}
