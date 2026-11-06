import { StudioResourceThumbnail } from "~/authoring-form/ui/StudioResourceThumbnail";
import { ArrowUpRight } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { LineEditLink } from "~/production-authoring/ui/LineEditLink";
import { ProductionBadges } from "~/production-authoring/ui/ProductionBadges";
import { ProductionLineDetail } from "~/item-authoring/ui/ProductionLineDetail";
import { InfluenceSummary } from "~/influence/ui/InfluenceSummary";
import { formatDurationFn } from "~/ui/fn/formatDurationFn";
import { FactList } from "~/ui/ui/FactList";
import { Fact } from "~/ui/ui/Fact";

/** Presents Production settings and its owned recipe without a shared-definition lookup. */
export const ProductionBindingDetail = ({
	item,
	production,
}: {
	readonly item: ItemSchema.Type;
	readonly production: ProductionLineSchema.Type;
}) => {
	const line = production;
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="StudioProductionBindingDetail"
		>
			<StudioRootCard dataUi="StudioProductionSettingsDetail">
				<div className="flex min-w-0 items-center gap-2">
					{production.artwork === undefined ? null : (
						<StudioResourceThumbnail
							resourceUid={production.artwork}
							size="sm"
						/>
					)}
					<LineEditLink
						itemUid={item.uid}
						lineUid={line.uid}
						productionUid={production.uid}
						sectionId="production"
					>
						{line.title}
						<ArrowUpRight className="size-4 shrink-0 text-muted" />
					</LineEditLink>
					<ProductionBadges
						isDefault={item.production?.defaultLineUid === production.uid}
					/>
				</div>
				<FactList>
					<Fact
						label="Duration"
						value={formatDurationFn(production.runtimeMs.base)}
					/>
					<Fact
						label="Interface"
						value={production.ui === "simple" ? "Simple" : "Default"}
					/>
					<Fact
						label="Available"
						value={
							production.available === undefined
								? "Always"
								: (item.conditions.find(({ uid }) => uid === production.available)
										?.title ?? "Condition not found.")
						}
					/>
					<Fact
						label="Visible"
						value={
							production.visible === undefined
								? "Always"
								: (item.conditions.find(({ uid }) => uid === production.visible)
										?.title ?? "Condition not found.")
						}
					/>
				</FactList>
				{production.runtimeMs.influences?.map((influence) => (
					<InfluenceSummary
						key={influence.uid}
						item={item}
						target="duration"
						influence={influence}
					/>
				))}
			</StudioRootCard>
			<ProductionLineDetail
				item={item}
				line={line}
				target={{
					sectionId: "production",
					productionUid: production.uid,
				}}
			/>
		</div>
	);
};
