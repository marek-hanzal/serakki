import { StudioResourceThumbnail } from "~studio/authoring-form/ui/StudioResourceThumbnail";
import { ArrowUpRight } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { ProductionEditLink } from "~studio/production-authoring/ui/ProductionEditLink";
import { ProductionLineDetail } from "~studio/item-authoring/ui/ProductionLineDetail";
import { formatDurationFn } from "~/primitive/fn/formatDurationFn";
import { FactList } from "~studio/studio-control/ui/FactList";
import { Fact } from "~studio/studio-control/ui/Fact";

/** Presents Production settings and its owned recipe without a shared-definition lookup. */
export const ProductionBindingDetail = ({
	item,
	production,
}: {
	readonly item: ItemSchema.Type;
	readonly production: ProductionLineSchema.Type;
}) => {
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
					<ProductionEditLink
						itemUid={item.uid}
						productionUid={production.uid}
					>
						{production.title}
						<ArrowUpRight className="size-4 shrink-0 text-muted" />
					</ProductionEditLink>
				</div>
				<FactList>
					<Fact
						label="Duration"
						value={formatDurationFn(production.runtimeMs)}
					/>
					<Fact
						label="Interface"
						value={production.ui === "simple" ? "Simple" : "Detailed"}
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
						label="Run while"
						value={
							production.runWhile === undefined
								? "Always"
								: (item.conditions.find(({ uid }) => uid === production.runWhile)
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
			</StudioRootCard>
			<ProductionLineDetail
				item={item}
				line={production}
			/>
		</div>
	);
};
