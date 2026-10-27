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
								"Combines a base image and optional overlay at one shared scale.\n\nArtwork changes only appearance, never placement or gameplay.\n"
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
								label="Item interface"
								description={
									<Markdown>
										{
											"**Direct** keeps the item visible on the Board. A plain click runs its effective Default line without opening Item Detail. Missing or unavailable actions do nothing; Board clicks never fall back to Detail. References from recipes, inputs and outputs open the same standard single-line Detail as Simple.\n\n**Simple** uses the standard vertical Detail with only the visible effective Default manual line, its inputs and work controls. It has no Default selection toggle; without a visible Default, it shows item information only. **Default** uses the same layout with all visible manual lines and their selection controls. A plain Board click opens Item Detail in both modes.\n\nShift+left click or middle click runs the Default line and Ctrl+click fills its queue. Simple and Default fall back to Detail when the action is unavailable; Direct never does. Without a Default line, no click starts production.\n\nLifetime, interval lines, Actions, movement and merges keep their own rules.\n"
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
								label="Queue capacity"
								description={
									<Markdown>
										{
											"Maximum work accepted across all lines on this item.\n\nThe active job counts too.\n"
										}
									</Markdown>
								}
								value={item.maxQueueSize}
							/>
							<DetailFact
								label="Termination mode"
								value={
									item.terminationMode === "kill-switch"
										? "Stop immediately"
										: "Wait for output"
								}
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
								"Production is enabled when the item has at least one line.\n\nEach line has its own time, requirements, rules and output. All lines share one queue.\n"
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
