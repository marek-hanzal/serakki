import { Markdown } from "~/ui/ui/Markdown";
import { StudioMusicSelection } from "~/music-authoring/ui/StudioMusicSelection";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

import { CopyButton } from "~/ui/ui/CopyButton";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { ProductionSummaryDetail } from "~/item-authoring/ui/ProductionSummaryDetail";
import { ArtworkDetail } from "~/item-authoring/ui/ArtworkDetail";
import { InteractionsDetail } from "~/item-authoring/ui/InteractionsDetail";
import { ItemDetailSectionHeader } from "~/item-authoring/ui/ItemDetailSectionHeader";
import { DetailFact } from "~/item-authoring/ui/DetailFact";
import { ConnectionsSummaryDetail } from "~/item-authoring/ui/ConnectionsSummaryDetail";

import { match } from "ts-pattern";

/** Presents the authored identity and storage contract of one item. */
export const IdentityDetail = ({ item }: { readonly item: ItemSchema.Type }) => {
	return (
		<div className="grid gap-[var(--ak-viewport-gap)] min-[64rem]:grid-cols-2">
			<section
				className="grid min-w-0 grid-rows-[auto_1fr] gap-3"
				data-ui="StudioItemArtworkDetail"
			>
				<ItemDetailSectionHeader
					itemUid={item.uid}
					sectionId="artwork"
					title="Artwork"
					description={
						<Markdown>
							{
								"Assigns one Material at the selected tile scale.\n\nArtwork changes only appearance, never placement or gameplay.\n"
							}
						</Markdown>
					}
				/>
				<StudioRootCard
					className="content-start"
					dataUi="StudioItemArtworkDetailCard"
				>
					<ArtworkDetail item={item} />
				</StudioRootCard>
			</section>
			<section
				className="grid min-w-0 grid-rows-[auto_1fr] gap-3"
				data-ui="StudioItemUidentityDetail"
			>
				<ItemDetailSectionHeader
					itemUid={item.uid}
					sectionId="identity"
					title="Item"
				/>
				<StudioRootCard dataUi="StudioItemDetailCard">
					<div className="grid content-start gap-5">
						<FactList>
							<DetailFact
								label="Groups"
								description="Definition memberships shared by every runtime instance. Open Explore → Group to inspect or edit them."
								value={item.groups?.join(", ") || "No groups"}
							/>
							<DetailFact
								label="Item interface"
								description="Authored presentation, independent of primary activation and gameplay capabilities."
								value={match(item.ui)
									.with("detail", () => "Detail")
									.with("reaction", () => "Reaction")
									.with("simple-production", () => "Simple Production")
									.with("production", () => "Production")
									.exhaustive()}
							/>
							<DetailFact
								label="Primary activation"
								description="Default Production enqueues the effective Default, falling back to the selected interface if missing or unavailable. References always open the interface."
								value={item.trigger === "open" ? "Open" : "Default Production"}
							/>
							<DetailFact
								label="Board progress"
								description="Controls whether progress is shown on the Board."
								value={match(item.progress)
									.with("default", () => "Default")
									.with("hidden", () => "Hidden")
									.exhaustive()}
							/>
							<DetailFact
								label="Queue capacity"
								description={
									<Markdown>
										{
											"Maximum work accepted across all lines on this item.\n\nThe active job counts too.\n"
										}
									</Markdown>
								}
								value={item.production?.maxQueueSize ?? "No Production configured"}
							/>
						</FactList>
						<div className="grid min-w-0 grid-cols-2 items-start gap-x-8">
							<StudioMusicSelection resourceUid={item.music} />
							<FactList columns={1}>
								<Fact
									label="Item UID"
									mono
									value={
										<div className="flex items-center gap-2">
											<span className="min-w-0">{item.uid}</span>
											<CopyButton value={item.uid} />
										</div>
									}
								/>
							</FactList>
						</div>
						{item.description === undefined ? null : (
							<FactList columns={1}>
								<Fact
									label="Description"
									value={item.description}
								/>
							</FactList>
						)}
						{item.keywords === undefined ? null : (
							<FactList columns={1}>
								<Fact
									label="Keywords"
									value={item.keywords}
								/>
							</FactList>
						)}
					</div>
				</StudioRootCard>
			</section>
			<section
				className="grid min-w-0 grid-rows-[auto_1fr] gap-3"
				data-ui="StudioItemInteractionsDetail"
			>
				<ItemDetailSectionHeader
					itemUid={item.uid}
					sectionId="interactions"
					title="Apply / Receive"
					description={
						<Markdown>
							{
								"Apply belongs to the dragged Item and selects its target; Receive belongs to the target and selects the incoming Item. Both use Item, Group or Any. First matching Apply wins before first matching Receive, in authored order. Apply Any shadows every Receive; selected rejection never tries another rule or Swap.\n\nChoose which participant runs first and optionally give each one a weighted pool of this Item's Lines. Both configured branches must succeed together. Lines apply their inputs and ordinary Outcomes; an absent branch performs no work.\n"
							}
						</Markdown>
					}
				/>
				<InteractionsDetail item={item} />
			</section>
			<section
				className="grid min-w-0 grid-rows-[auto_1fr] gap-3"
				data-ui="StudioItemProductionSummary"
			>
				<ItemDetailSectionHeader
					itemUid={item.uid}
					sectionId="production"
					title="Production"
					description={
						<Markdown>
							{
								"Lines define shared requirements and Outcomes. Enable Production separately, then choose which Lines it offers. An enabled Production can have no assignments yet.\n\nEach assignment owns its duration and player controls. All assignments on this Item share one queue. A Line definition alone does not enable Production."
							}
						</Markdown>
					}
				/>
				<ProductionSummaryDetail item={item} />
			</section>
			<ConnectionsSummaryDetail item={item} />
		</div>
	);
};
