import { ArrowRight, ArrowUpRight, Download, MessagesSquare, Play } from "lucide-react";
import { readDesktopDownloadPlatformsFn } from "~/desktop-download/fn/readDesktopDownloadPlatformsFn";
import { DesktopDownloadButton } from "~/desktop-download/ui/DesktopDownloadButton";
import { siteIdentity } from "~/site-head/config/siteIdentity";
import { ArtworkCardContent, artworkCardClassName } from "~/ui/ui/ArtworkCard";
import { ArtworkCardLink } from "~/ui/ui/ArtworkCardLink";
import { MyGameLayout } from "./MyGameLayout";
import {
	readConfiguredOfferFn,
	readConfiguredProductStageFn,
} from "~/stripe/config/configuredOffers";
import { readProductStageLabelFn } from "~/stripe/fn/readProductStageLabelFn";

/** The handwritten Mini entry selects its exact Game; downloads retain fresh server admission. */
export function MyMiniSerapacks({ hasSerakki }: { readonly hasSerakki: boolean }) {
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
				data-ui="MyMiniSerapacks"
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
					<ArtworkCardLink
						data-action="play mini"
						to="/my/game/$packageId/board"
						params={{
							packageId: "serakki-mini",
						}}
						search={{}}
						preload={false}
						className="hover:border-accent"
						label="Serakki Mini"
						description="Your next discovery is waiting."
						artwork={
							<span className="relative isolate flex h-48 w-full flex-col items-center justify-center gap-6">
								<span className="pointer-events-none absolute inset-8 -z-1 rounded-full bg-accent/10 blur-2xl" />
								<span className="-rotate-6 text-7xl font-bold italic tracking-[-0.07em] text-accent">
									Mini.
								</span>
								<Play className="size-7 fill-current text-accent" />
							</span>
						}
					/>
					<ArtworkCardLink
						data-action={hasSerakki ? "open serakki serapacks" : "get serakki"}
						to={hasSerakki ? "/my/serakki/serapacks" : "/my/serakki/claim"}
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
				<section
					className="mt-12 border-t border-line pt-8"
					data-ui="MyMiniDownloads"
				>
					<div className="grid grid-cols-3 gap-5">
						{readDesktopDownloadPlatformsFn("mini").map((platform) => (
							<div
								key={platform.id}
								className="min-w-0"
							>
								<DesktopDownloadButton
									file={platform.file}
									variant="card"
									className={`${artworkCardClassName} h-32 w-full grid-cols-1 grid-rows-1 items-stretch justify-stretch border-0 border-l-2 p-0 font-normal shadow-none hover:border-accent disabled:hover:border-line-strong`}
								>
									<ArtworkCardContent
										artworkClassName="pointer-events-none absolute inset-0 min-h-0 p-0"
										label={platform.name}
										description={platform.format}
										artwork={
											<span className="relative isolate grid h-14 w-full place-items-center text-accent group-hover:text-accent-hover">
												<span className="pointer-events-none absolute inset-8 -z-1 rounded-full bg-accent/6 blur-2xl" />
												<Download
													className="size-14"
													strokeWidth={1.5}
												/>
											</span>
										}
									/>
								</DesktopDownloadButton>
								<div className="mt-3 px-1">
									<DesktopDownloadButton
										file={platform.alternativeFile}
										className="text-xs text-muted hover:text-accent"
									>
										{platform.alternativeLabel}{" "}
										<ArrowRight className="ml-1 inline size-3" />
									</DesktopDownloadButton>
								</div>
							</div>
						))}
					</div>
				</section>
			</div>
		</MyGameLayout>
	);
}
