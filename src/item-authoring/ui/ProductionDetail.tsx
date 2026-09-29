import { ProductionLineOption } from "~/production-authoring/ui/ProductionLineOption";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { EditorCollectionSelector } from "~/editor-control/ui/EditorCollectionSelector";
import { readCapabilityRelatedTermsFn } from "~/item-authoring/fn/readCapabilityRelatedTermsFn";
import { Factory } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { ProductionLineDetail } from "~/item-authoring/ui/ProductionLineDetail";
import { DisabledCapabilityDetail } from "~/item-authoring/ui/DisabledCapabilityDetail";
import { EditorRootCard } from "~/authoring-shell/ui/EditorRootCard";
import { useTranslator } from "~/translation/ui/useTranslator";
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
	const translator = useTranslator();
	const project = useEditorProject();
	const section = DetailSections[kind];
	const title = {
		manual: translator.textFn("Product lines"),
		interval: translator.textFn("Interval lines"),
		lifetime: translator.textFn("Lifetime lines"),
		units: translator.textFn("Unit lines"),
	}[kind];
	const lines = item.lines.filter((line) => readLineSectionFn(line) === section.section);
	if (kind !== "manual" && lines.length === 0) return null;
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="EditorItemProductionDetail"
		>
			{lines.length > 0 ? (
				<EditorCollectionSelector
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
				</EditorCollectionSelector>
			) : (
				<EditorRootCard dataUi="EditorProductionDisabledCard">
					<DisabledCapabilityDetail
						capability="production"
						itemUid={item.uid}
						title={translator.textFn("Item production empty title")}
						actionLabel={translator.textFn("Enable")}
						icon={Factory}
						size="large"
					/>
				</EditorRootCard>
			)}
		</div>
	);
};
