import { match, P } from "ts-pattern";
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
	readonly value: ReadonlyArray<
		| WeightedLinesSchema.Candidate
		| {
				readonly lineUid: LineReferenceSchema.Type["lineUid"];
				readonly weight?: LineReferenceSchema.Type["weight"];
				readonly available?: LineReferenceSchema.Type["available"];
		  }
	>;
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
	const entries = value.map((candidate) =>
		match(candidate)
			.with(
				{
					line: P.select(),
				},
				(line) => ({
					...candidate,
					line,
					lineUid: line.uid,
				}),
			)
			.otherwise(({ lineUid, ...reference }) => ({
				...reference,
				lineUid,
				line: item.lines.find(({ uid }) => uid === lineUid),
			})),
	);
	return (
		<StudioCollectionSelector
			dataUi="StudioLineReferencesDetail"
			label="Lines"
			navigationCard
			count={entries.length}
			itemLabelFn={(index) => entries[index].line?.title ?? "Line not found."}
			itemSearchTermsFn={(index) => [
				entries[index].lineUid,
				entries[index].available ?? "",
				item.conditions.find(({ uid }) => uid === entries[index].available)?.title ?? "",
				entries[index].line?.description ?? "",
			]}
			itemRelatedSearchTermsFn={(index) => {
				const line = entries[index].line;
				return line === undefined
					? []
					: readCapabilityRelatedTermsFn(
							line,
							project.config,
							item,
							entries[index].available === undefined
								? []
								: [
										entries[index].available,
									],
						);
			}}
			renderItemContentFn={(index, label) => {
				const line = entries[index].line;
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
				const line = entries[index].line;
				return line === undefined ? null : (
					<div className="grid gap-[var(--ak-viewport-gap)]">
						{entries[index].weight === undefined ? null : (
							<FactList>
								<Fact
									label="Available"
									value={
										entries[index].available === undefined
											? "Always"
											: (item.conditions.find(
													({ uid }) => uid === entries[index].available,
												)?.title ?? "Condition not found.")
									}
								/>
								<Fact
									label="Weight"
									value={entries[index].weight}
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
