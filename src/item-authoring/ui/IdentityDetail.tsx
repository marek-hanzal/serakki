import { CounterDefinitionDetail } from "~/counter/ui/CounterDefinitionDetail";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { Gauge } from "lucide-react";
import { Markdown } from "~/ui/ui/Markdown";
import { StudioMusicSelection } from "~/music-authoring/ui/StudioMusicSelection";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

import { CopyButton } from "~/ui/ui/CopyButton";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { ArtworkTilePreview } from "~/item-authoring/ui/ArtworkTilePreview";
import { MaterialDetailReference } from "~/material-authoring/ui/MaterialDetailReference";
import { DetailFact } from "~/item-authoring/ui/DetailFact";

import { match } from "ts-pattern";

/** Presents the authored identity and storage contract of one item. */
export const IdentityDetail = ({
	item,
	counterUid,
}: {
	readonly item: ItemSchema.Type;
	readonly counterUid?: string;
}) => {
	const selectedCounter = item.counters?.find(({ uid }) => uid === counterUid);
	const counters =
		selectedCounter === undefined
			? (item.counters ?? [])
			: [
					selectedCounter,
				];
	return (
		<div className="grid grid-cols-2 gap-[var(--ak-viewport-gap)]">
			<section
				className="grid min-w-0 content-start"
				data-ui="StudioItemArtworkDetail"
			>
				<StudioRootCard
					className="content-start"
					dataUi="StudioItemArtworkDetailCard"
				>
					<ArtworkTilePreview
						className="aspect-square size-auto w-full"
						materialUid={item.artwork.materialUid}
						scale={item.artwork.scale}
						lighting={item.lighting}
					/>
				</StudioRootCard>
			</section>
			<section
				className="grid min-w-0 content-start"
				data-ui="StudioItemUidentityDetail"
			>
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
						<StudioMusicSelection
							resourceUid={item.music}
							summaryAside={
								<DetailFact
									label="Appearance"
									value={
										<span className="inline-flex flex-wrap items-baseline gap-x-1">
											<MaterialDetailReference
												materialUid={item.artwork.materialUid}
											/>
											<span>· ×{Number(item.artwork.scale.toFixed(2))}</span>
										</span>
									}
								/>
							}
						/>
						{counters.length === 0 ? null : (
							<section
								className="grid gap-4"
								data-ui="StudioItemCounterDetails"
							>
								<StudioFormSectionDivider
									title="Counters"
									icon={Gauge}
								/>
								{counters.map((counter) => (
									<CounterDefinitionDetail
										key={counter.uid}
										item={item}
										counter={counter}
									/>
								))}
							</section>
						)}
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
