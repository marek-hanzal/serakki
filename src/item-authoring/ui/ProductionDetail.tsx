import { ProductionLineOption } from "~/production-authoring/ui/ProductionLineOption";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { readCapabilityRelatedTermsFn } from "~/item-authoring/fn/readCapabilityRelatedTermsFn";
import { Factory } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { ProductionLineDetail } from "~/item-authoring/ui/ProductionLineDetail";
import { DisabledCapabilityDetail } from "~/item-authoring/ui/DisabledCapabilityDetail";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";

import { readLineSectionFn } from "~/item-authoring/fn/readLineSectionFn";

const DetailSections = {
	manual: {
		section: "production",
	},
	interval: {
		section: "interval",
	},
	lifetime: {
		section: "lifetime",
	},
	units: {
		section: "units",
	},
} as const;

/** Presents the authored production lines and their input/outcome flows. */
export const ProductionDetail = ({
	item,
	kind = "manual",
}: {
	readonly item: ItemSchema.Type;
	readonly kind?: "manual" | "lifetime" | "interval" | "units";
}) => {
	const project = useStudioProject();
	const section = DetailSections[kind];
	const title = {
		manual: "Production lines",
		interval: "Interval lines",
		lifetime: "Lifetime lines",
		units: "Unit lines",
	}[kind];
	const lines = item.lines.filter((line) => readLineSectionFn(line) === section.section);
	if (kind !== "manual" && lines.length === 0) return null;
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="StudioItemProductionDetail"
		>
			{lines.length > 0 ? (
				<StudioCollectionSelector
					key={item.uid}
					count={lines.length}
					itemLabelFn={(index) => lines[index].title}
					renderItemContentFn={(index, label) => (
						<ProductionLineOption
							items={project.config.itemById}
							line={lines[index]}
							label={label}
						/>
					)}
					itemSearchTermsFn={(index) => [
						lines[index].uid,
						lines[index].description ?? "",
					]}
					itemRelatedSearchTermsFn={(index) =>
						readCapabilityRelatedTermsFn(lines[index], project.config.itemById)
					}
					label={title}
					navigationCard
				>
					{(index) => (
						<ProductionLineDetail
							itemUid={item.uid}
							line={lines[index]}
						/>
					)}
				</StudioCollectionSelector>
			) : (
				<StudioRootCard dataUi="StudioProductionDisabledCard">
					<DisabledCapabilityDetail
						capability="production"
						itemUid={item.uid}
						title="Let this item produce other items."
						actionLabel="Enable"
						icon={Factory}
						size="large"
					/>
				</StudioRootCard>
			)}
		</div>
	);
};
