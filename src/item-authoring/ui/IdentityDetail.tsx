import { Markdown } from "~/ui/ui/Markdown";
import { StudioMusicSelection } from "~/music-authoring/ui/StudioMusicSelection";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

import { CopyButton } from "~/ui/ui/CopyButton";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { ProductionSummaryDetail } from "~/item-authoring/ui/ProductionSummaryDetail";
import { ArtworkDetail } from "~/item-authoring/ui/ArtworkDetail";
import { MergesDetail } from "~/item-authoring/ui/MergesDetail";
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
								description={
									<Markdown>
										{
											"Choose what happens when the player clicks this Item.\n\n- **Direct:** run the Default recipe straight from the Board. If it cannot run, the click does nothing.\n- **Simple:** open the Item's details with just the Default recipe and its controls. If there is no visible Default recipe, show the Item's information only.\n- **Default:** open the Item's details with all visible manual recipes so the player can choose.\n\nShift-click or middle-click runs the Default recipe; Ctrl-click fills its queue. In Simple and Default modes, these clicks open the Item's details if the recipe cannot run. Direct mode keeps the player on the Board instead.\n\nLinks from recipes can still open a Direct Item's details. Timers and merges work the same in all three modes."
										}
									</Markdown>
								}
								value={match(item.ui)
									.with("direct", () => "Direct")
									.with("simple", () => "Simple")
									.with("default", () => "Default")
									.exhaustive()}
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
				data-ui="StudioItemMergesDetail"
			>
				<ItemDetailSectionHeader
					itemUid={item.uid}
					sectionId="merges"
					title="Merges"
					description={
						<Markdown>
							{
								"Use, Consume and Spend start when you drop this item onto its selected target. Space starts when another item is dropped onto this one, unless that item owns an explicit merge for this target.\n\nIt updates or transports the dragged item, updates the receiving item, then applies any extra outcome.\n"
							}
						</Markdown>
					}
				/>
				<MergesDetail item={item} />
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
