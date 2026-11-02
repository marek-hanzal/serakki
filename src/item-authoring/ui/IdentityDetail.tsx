import { Markdown } from "~/ui/ui/Markdown";
import { StudioMusicSelection } from "~/music-authoring/ui/StudioMusicSelection";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

import { CopyButton } from "~/ui/ui/CopyButton";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { ArtworkDetail } from "~/item-authoring/ui/ArtworkDetail";
import { ItemDetailSectionHeader } from "~/item-authoring/ui/ItemDetailSectionHeader";
import { DetailFact } from "~/item-authoring/ui/DetailFact";

import { match } from "ts-pattern";

/** Presents the authored identity and storage contract of one item. */
export const IdentityDetail = ({ item }: { readonly item: ItemSchema.Type }) => {
	return (
		<div className="grid grid-cols-2 gap-[var(--ak-viewport-gap)]">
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
						<StudioMusicSelection resourceUid={item.music} />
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
		</div>
	);
};
