import { StudioResourceThumbnail } from "~/authoring-form/ui/StudioResourceThumbnail";
import { ArrowUpRight } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionSchema } from "~/production/schema/ProductionSchema";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { LineEditLink } from "~/production-authoring/ui/LineEditLink";
import { ProductionBadges } from "~/production-authoring/ui/ProductionBadges";
import { ProductionLineDetail } from "~/item-authoring/ui/ProductionLineDetail";
import { readInfluenceChangeLabelFn } from "~/influence/fn/readInfluenceChangeLabelFn";
import { formatDurationFn } from "~/ui/fn/formatDurationFn";
import { FactList } from "~/ui/ui/FactList";
import { Fact } from "~/ui/ui/Fact";

/** Presents binding settings separately from its reusable Line's requirements and results. */
export const ProductionBindingDetail = ({
	item,
	production,
}: {
	readonly item: ItemSchema.Type;
	readonly production: ProductionSchema.Type;
}) => {
	const line = item.lines.find(({ uid }) => uid === production.lineUid);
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
						lineUid={production.lineUid}
						productionUid={production.uid}
						sectionId="production"
					>
						{line?.title ?? "Line not found."}
						<ArrowUpRight className="size-4 shrink-0 text-muted" />
					</LineEditLink>
					<ProductionBadges production={production} />
				</div>
				<FactList>
					<Fact
						label="Duration"
						value={formatDurationFn(production.runtimeMs)}
					/>
					<Fact
						label="Interface"
						value={production.ui === "simple" ? "Simple" : "Default"}
					/>
					<Fact
						label="Show"
						value={
							item.conditions.find(({ uid }) => uid === production.show)?.title ??
							"Condition not found."
						}
					/>
					<Fact
						label="Hide"
						value={
							item.conditions.find(({ uid }) => uid === production.hide)?.title ??
							"Condition not found."
						}
					/>
				</FactList>
				{(production.influences?.length ?? 0) === 0 ? null : (
					<FactList columns={1}>
						<Fact
							label="Influences"
							value={
								<div className="grid gap-2">
									{production.influences?.map((influenceUid) => {
										const influence = item.influences.find(
											({ uid }) => uid === influenceUid,
										);
										return (
											<span key={influenceUid}>
												{influence === undefined
													? "Influence not found."
													: `${influence.title} — ${readInfluenceChangeLabelFn(influence.modifier)}`}
											</span>
										);
									})}
								</div>
							}
						/>
					</FactList>
				)}
			</StudioRootCard>
			{line === undefined ? null : (
				<ProductionLineDetail
					item={item}
					line={line}
				/>
			)}
		</div>
	);
};
