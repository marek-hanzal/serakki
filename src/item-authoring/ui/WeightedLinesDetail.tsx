import type { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";
import { readItemLineSubjectsFn } from "~/item-definition/fn/readItemLineSubjectsFn";
import type { ItemLineUse } from "~/item-definition/type/ItemLineUse";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { ProductionLineDetail } from "~/item-authoring/ui/ProductionLineDetail";
import { readCapabilityRelatedTermsFn } from "~/item-authoring/fn/readCapabilityRelatedTermsFn";
import { ProductionLineOption } from "~/production-authoring/ui/ProductionLineOption";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import type { LineEditLink } from "~/production-authoring/ui/LineEditLink";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";

/** Displays the recipes and weights of one authored pool. */
export const WeightedLinesDetail = ({
	item,
	value,
	interactionUse,
	target,
}: {
	readonly item: ItemSchema.Type;
	readonly interactionUse?: Pick<
		Extract<
			ItemLineUse,
			{
				type: "interaction";
			}
		>,
		"sourceUid" | "interactionBranch"
	>;
	readonly value: readonly WeightedLinesSchema.Candidate[];
	readonly target: LineEditLink.Target;
}) => {
	const project = useStudioProject();
	const selfItemUidFn = (lineUid: string) => {
		const subjects = readItemLineSubjectsFn({
			item,
			lineUid,
			items: [
				...project.config.itemById.values(),
			],
			executionUid:
				interactionUse === undefined
					? undefined
					: readItemLineUseUidFn({
							type: "interaction",
							uid: interactionUse.sourceUid,
							branch: interactionUse.interactionBranch,
							lineUid,
						}),
		});
		return subjects.length === 1 ? subjects[0].uid : null;
	};
	return (
		<StudioCollectionSelector
			dataUi="StudioWeightedLinesDetail"
			label="Lines"
			navigationCard
			count={value.length}
			itemLabelFn={(index) => value[index].line.title}
			itemSearchTermsFn={(index) => [
				value[index].line.uid,
				value[index].available ?? "",
				item.conditions.find(({ uid }) => uid === value[index].available)?.title ?? "",
				value[index].line.description ?? "",
			]}
			itemRelatedSearchTermsFn={(index) => {
				const { line, available } = value[index];
				return readCapabilityRelatedTermsFn(
					line,
					project.config,
					item,
					available === undefined
						? []
						: [
								available,
							],
				);
			}}
			renderItemContentFn={(index, label) => (
				<ProductionLineOption
					ownerItem={item}
					selfItemUid={selfItemUidFn(value[index].line.uid)}
					line={value[index].line}
					label={label}
					items={project.config.itemById}
				/>
			)}
		>
			{(index) => {
				const line = value[index].line;
				return (
					<div className="grid gap-[var(--ak-viewport-gap)]">
						<FactList>
							<Fact
								label="Available"
								value={
									value[index].available === undefined
										? "Always"
										: (item.conditions.find(
												({ uid }) => uid === value[index].available,
											)?.title ?? "Condition not found.")
								}
							/>
							<Fact
								label="Weight"
								value={value[index].weight}
							/>
						</FactList>
						<ProductionLineDetail
							item={item}
							line={line}
							target={target}
							executionUid={
								interactionUse === undefined
									? undefined
									: readItemLineUseUidFn({
											type: "interaction",
											uid: interactionUse.sourceUid,
											branch: interactionUse.interactionBranch,
											lineUid: line.uid,
										})
							}
						/>
					</div>
				);
			}}
		</StudioCollectionSelector>
	);
};
