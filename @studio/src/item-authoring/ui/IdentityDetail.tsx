import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { CounterDefinitionDetail } from "~studio/counter/ui/CounterDefinitionDetail";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { Gauge } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

import { CopyButton } from "~studio/studio-control/ui/CopyButton";
import { Fact } from "~studio/studio-control/ui/Fact";
import { InfoTooltip } from "~studio/studio-control/ui/InfoTooltip";
import { FactList } from "~studio/studio-control/ui/FactList";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { ArtworkTilePreview } from "~studio/item-authoring/ui/ArtworkTilePreview";
import { MaterialDetailReference } from "~studio/material-authoring/ui/MaterialDetailReference";

import { match } from "ts-pattern";

/** Presents the authored identity and storage contract of one item. */
export const IdentityDetail = ({
	item,
	counterUid,
}: {
	readonly item: ItemSchema.Type;
	readonly counterUid?: number;
}) => {
	const project = useStudioProject();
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
							<Fact
								label="Groups"
								labelSuffix={
									<InfoTooltip content="Definition memberships shared by every runtime instance. Open Item → Group to inspect or edit them." />
								}
								value={
									item.groups
										?.map(
											(groupUid) =>
												project.config.groups.find(
													({ uid }) => uid === groupUid,
												)?.title ?? "Missing Group",
										)
										.join(", ") || "No groups"
								}
							/>
							<Fact
								label="Item interface"
								labelSuffix={
									<InfoTooltip content="Authored presentation, independent of primary activation and gameplay capabilities." />
								}
								value={match(item.ui)
									.with("detail", () => "Detail")
									.with("action", () => "Action")
									.with("production", () => "Production")
									.exhaustive()}
							/>
							<Fact
								label="Primary activation"
								labelSuffix={
									<InfoTooltip content="Action starts the Item’s single recipe when the owner is idle and all requirements pass, falling back to the selected interface otherwise." />
								}
								value={item.trigger === "open" ? "Open" : "Action"}
							/>

							<Fact
								label="Item UID"
								mono
								value={
									<div className="flex items-center gap-2">
										<span className="min-w-0">{item.uid}</span>
										<CopyButton value={String(item.uid)} />
									</div>
								}
							/>
							<Fact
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
						</FactList>
						{counters.length === 0 ? null : (
							<section
								className="grid gap-4"
								data-ui="StudioItemCounterDetails"
							>
								<FormSectionDivider
									title="Initial Counters"
									icon={Gauge}
								/>
								{counters.map((counter) => (
									<CounterDefinitionDetail
										key={counter.uid}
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
