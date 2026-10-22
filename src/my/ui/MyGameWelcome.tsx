import { ArrowRight, Play } from "lucide-react";
import { readWebsiteImageSourceFn } from "~/site-playground/fn/readWebsiteImageSourceFn";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import type { PurchaseContractSummarySchema } from "~/purchase-contract/schema/PurchaseContractSummarySchema";
import { PurchaseContracts } from "~/purchase-contract/ui/PurchaseContracts";
import { MyGameLayout } from "./MyGameLayout";

/** Product routes admit current access; this welcome remains available on repeat visits. */
export function MyGameWelcome({
	edition,
	contracts,
}: {
	readonly edition: "mini" | "serakki";
	readonly contracts: readonly PurchaseContractSummarySchema.Type[];
}) {
	const mini = edition === "mini";
	return (
		<MyGameLayout edition={edition}>
			<section
				className="grid w-full grid-cols-[1fr_22rem] items-center gap-16"
				data-ui="MyGameWelcome"
			>
				<div>
					<h1 className="text-6xl leading-tight font-bold tracking-tight">
						It’s yours.
						<br />
						<span className="italic text-accent">
							{mini ? "Go explore." : "Make some trouble."}
						</span>
					</h1>
					<p className="mt-6 max-w-100 text-lg leading-relaxed text-muted">
						{mini
							? "Serakki Mini is ready whenever you are. Your first discovery is waiting on the other side."
							: "Your worlds, your rules. Explore Serakki, discover Mini or make something of your own in Studio."}
					</p>
					<PurchaseContracts
						contracts={contracts}
						welcome
					/>
					<div className="mt-8 flex items-center justify-between gap-6">
						<PrimaryButtonLink
							className="h-16 w-72 shrink-0 justify-between rounded-raised-action px-6 text-xl font-extrabold shadow-raised-action transition-[background,transform,box-shadow] duration-180 active:translate-y-1 active:shadow-raised-action-pressed"
							data-action={`open ${edition} home`}
							to={mini ? "/my/mini/home" : "/my/serakki/home"}
							preload={false}
						>
							{mini ? "Explore Mini" : "Explore Serakki"}{" "}
							<ArrowRight className="size-6 shrink-0" />
						</PrimaryButtonLink>
						<LinkButtonLink
							className="inline-flex shrink-0 items-center gap-2 text-sm"
							data-action={`play ${edition}`}
							to="/my/game/$packageId/board"
							params={{
								packageId: mini ? "serakki-mini" : "serakki",
							}}
							search={{}}
							preload={false}
						>
							<Play className="size-4" />
							Jump straight in
						</LinkButtonLink>
					</div>
				</div>
				<img
					src={readWebsiteImageSourceFn(
						mini ? "world-homeland-portal" : "world-industrial-portal",
					)}
					alt=""
					className="size-88 object-contain drop-shadow-artwork"
					draggable={false}
				/>
			</section>
		</MyGameLayout>
	);
}
