import { ArrowRight } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { DesktopDownloads } from "~/desktop-download/ui/DesktopDownloads";
import { ArtworkCardLink } from "~/ui/ui/ArtworkCardLink";
import { MyDiscordCard } from "./MyDiscordCard";
import { MyGameLayout } from "./MyGameLayout";
import { MyMiniGameCard } from "./MyMiniGameCard";
import { readConfiguredOfferFn } from "~/stripe/fn/readConfiguredOfferFn";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { useMyVisitNavigation } from "./useMyVisitNavigation";

/** The handwritten Mini entry selects its exact Game; downloads retain fresh server admission. */
export function MyMiniHome({
	hasSerakki,
	hasDesktopAccess,
}: {
	readonly hasSerakki: boolean;
	readonly hasDesktopAccess: boolean;
}) {
	const navigation = useMyVisitNavigation();
	const offer = readConfiguredOfferFn("serakki");
	const offerCaption = offer === undefined ? "Currently unavailable" : "See what’s inside";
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
					<MyMiniGameCard
						blocked={navigation.blocked}
						readAdmittedFn={navigation.readAdmittedFn}
					/>
					<ArtworkCardLink
						{...readDataUiFn({
							dataUi: "MyMiniSerakkiCard",
							state: {
								disabled: navigation.blocked,
							},
						})}
						data-action={hasSerakki ? "open serakki home" : "get serakki"}
						to={hasSerakki ? "/my/serakki/home" : "/my/serakki/claim"}
						preload={false}
						onClick={(event) => {
							if (!navigation.readAdmittedFn()) event.preventDefault();
						}}
						className="hover:border-accent data-[ui-disabled=true]:cursor-not-allowed data-[ui-disabled=true]:opacity-60"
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
					<MyDiscordCard />
				</div>
				<p className="mt-8 text-sm leading-relaxed text-muted">
					Mini is free, including its desktop edition. Browser play and remote saves are
					supplementary services at no additional fee; they may be limited, suspended or
					retired under the{" "}
					<Link
						to="/legal/terms"
						data-action="read mini home terms"
						className="text-accent underline data-[ui-disabled=true]:cursor-not-allowed data-[ui-disabled=true]:text-muted"
						{...readDataUiFn({
							dataUi: "MyMiniHomeTerms",
							state: {
								disabled: navigation.blocked,
							},
						})}
						onClick={(event) => {
							if (!navigation.readAdmittedFn()) event.preventDefault();
						}}
					>
						Terms of Service
					</Link>
					. Ending hosting alone does not end lawful use of Mini you have downloaded.
				</p>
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
