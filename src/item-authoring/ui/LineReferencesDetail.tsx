import { readItemLineSubjectsFn } from "~/item-definition/fn/readItemLineSubjectsFn";
import type { ItemLineUse } from "~/item-definition/type/ItemLineUse";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { ProductionLineDetail } from "~/item-authoring/ui/ProductionLineDetail";
import { readCapabilityRelatedTermsFn } from "~/item-authoring/fn/readCapabilityRelatedTermsFn";
import { ProductionLineOption } from "~/production-authoring/ui/ProductionLineOption";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import type { LineReferenceSchema } from "~/production-line/schema/LineReferenceSchema";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";

/** Reads local definitions at their exact authored reference slots. */
export const LineReferencesDetail = ({
	item,
	value,
	interactionUse,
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
	readonly value: readonly {
		readonly lineUid: LineReferenceSchema.Type["lineUid"];
		readonly weight?: LineReferenceSchema.Type["weight"];
		readonly available?: LineReferenceSchema.Type["available"];
	}[];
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
	const lines = value.map(({ lineUid }) => item.lines.find(({ uid }) => uid === lineUid));
	return (
		<StudioCollectionSelector
			dataUi="StudioLineReferencesDetail"
			label="Lines"
			navigationCard
			count={value.length}
			itemLabelFn={(index) => lines[index]?.title ?? "Line not found."}
			itemSearchTermsFn={(index) => [
				value[index].lineUid,
				value[index].available ?? "",
				item.conditions.find(({ uid }) => uid === value[index].available)?.title ?? "",
				lines[index]?.description ?? "",
			]}
			itemRelatedSearchTermsFn={(index) => {
				const line = lines[index];
				return line === undefined
					? []
					: readCapabilityRelatedTermsFn(
							line,
							project.config,
							item,
							value[index].available === undefined
								? []
								: [
										value[index].available,
									],
						);
			}}
			renderItemContentFn={(index, label) => {
				const line = lines[index];
				return line === undefined ? (
					label
				) : (
					<ProductionLineOption
						ownerItem={item}
						selfItemUid={selfItemUidFn(line.uid)}
						line={line}
						label={label}
						items={project.config.itemById}
					/>
				);
			}}
		>
			{(index) => {
				const line = lines[index];
				return line === undefined ? null : (
					<div className="grid gap-[var(--ak-viewport-gap)]">
						{value[index].weight === undefined ? null : (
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
						)}
						<ProductionLineDetail
							item={item}
							line={line}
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
