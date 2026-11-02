import { Gauge } from "lucide-react";
import { useState, type ReactNode } from "react";
import { match } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { CounterTargetSchema } from "~/counter/schema/CounterTargetSchema";
import { StudioItemReferenceControl } from "~/authoring-form/ui/StudioItemReferenceControl";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { QueryDistanceControl } from "~/production-authoring/ui/QueryDistanceControl";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { ItemFormSectionLink } from "~/item-authoring/ui/ItemFormSectionLink";

export namespace CounterTargetControl {
	export interface Value {
		readonly target: CounterTargetSchema.Type;
		readonly counterUid: string;
	}
}

/** Selects an exact local Counter definition; its owner comes from the editable Item or query. */
export const CounterTargetControl = ({
	ownerItem,
	selfItemUid,
	onSelfItemUidChangeFn,
	target,
	counterUid,
	description = "Self is the exact consumer subject: an Apply/Receive branch uses its Dragged or Target Item. Selected Items uses the ordinary physical query. Counter UIDs remain local to the actual subject definition.",
	showTargetChoice = true,
	validationIssues = [],
	onChangeFn,
}: CounterTargetControl.Value & {
	readonly ownerItem?: Pick<ItemSchema.Type, "uid" | "title" | "counters">;
	readonly selfItemUid?: string | null;
	readonly onSelfItemUidChangeFn?: (itemUid: string) => void;
	readonly description?: ReactNode;
	readonly showTargetChoice?: boolean;
	readonly validationIssues?: readonly StudioFormValidationIssue[];
	readonly onChangeFn: (value: CounterTargetControl.Value) => void;
}) => {
	const project = useStudioProject();
	const [selectedSelfDefinition, setSelectedSelfDefinitionFn] = useState<{
		readonly ownerUid: string | undefined;
		readonly itemUid: string;
	}>();
	const localSelection =
		selectedSelfDefinition?.ownerUid === ownerItem?.uid
			? selectedSelfDefinition?.itemUid
			: undefined;
	const selfDefinitionUid =
		onSelfItemUidChangeFn === undefined
			? (localSelection ?? (selfItemUid === undefined ? ownerItem?.uid : selfItemUid) ?? "")
			: (selfItemUid ?? "");
	const itemUid = match(target)
		.with(
			{
				type: "self",
			},
			() => selfDefinitionUid,
		)
		.with(
			{
				type: "query",
			},
			({ query }) => query.selector.itemUid,
		)
		.exhaustive();
	const item = itemUid === ownerItem?.uid ? ownerItem : project.config.itemById.get(itemUid);
	const counters = item?.counters ?? [];
	return (
		<div
			className="grid min-w-0 gap-4"
			data-ui="CounterTargetControl"
		>
			{showTargetChoice ? (
				<StudioChoiceControl
					label="Whose Counter?"
					description={description}
					value={target.type}
					error={readStudioFormValidationErrorFn(validationIssues, "target")}
					options={[
						...(ownerItem === undefined
							? []
							: [
									{
										value: "self" as const,
										label: "Self",
									},
								]),
						{
							value: "query",
							label: "Selected Items",
						},
					]}
					onChangeFn={(type) =>
						onChangeFn({
							target:
								type === "self"
									? {
											type: "self",
										}
									: {
											type: "query",
											query: {
												selector: {
													type: "item",
													itemUid: "",
												},
												distance: "any",
											},
										},
							counterUid: "",
						})
					}
				/>
			) : null}
			{match(target)
				.with(
					{
						type: "self",
					},
					() => (
						<StudioItemReferenceControl
							label="Counter definition on"
							value={selfDefinitionUid}
							currentItem={ownerItem}
							description="Choose the subject definition that declares this local Counter UID. This picker does not change Self. Save validates the UID against every actual consumer subject, including all Group members."
							emptyDescription="Add a Counter to an Item in Logic → Counters, then return here to choose that Item."
							includeItemFn={(item) => (item.counters?.length ?? 0) > 0}
							onChangeFn={(itemUid) => {
								if (onSelfItemUidChangeFn === undefined)
									setSelectedSelfDefinitionFn({
										ownerUid: ownerItem?.uid,
										itemUid,
									});
								else onSelfItemUidChangeFn(itemUid);
								onChangeFn({
									target,
									counterUid: "",
								});
							}}
						/>
					),
				)
				.with(
					{
						type: "query",
					},
					(current) => (
						<div className="grid grid-cols-2 items-start gap-4">
							<StudioItemReferenceControl
								label="Item"
								clearLabel="Clear"
								value={current.query.selector.itemUid}
								currentItem={ownerItem}
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"target",
									"query",
									"selector",
									"itemUid",
								)}
								onChangeFn={(selectedItemUid) =>
									onChangeFn({
										target: {
											...current,
											query: {
												...current.query,
												selector: {
													type: "item",
													itemUid: selectedItemUid,
												},
											},
										},
										counterUid: "",
									})
								}
							/>
							<QueryDistanceControl
								value={current.query}
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"target",
									"query",
									"distance",
								)}
								onChangeFn={(query) =>
									onChangeFn({
										target: {
											...current,
											query: {
												...current.query,
												distance: query.distance,
											},
										},
										counterUid,
									})
								}
							/>
						</div>
					),
				)
				.exhaustive()}
			<StudioSearchCombobox
				label="Counter"
				clearLabel="Clear"
				description="Choose a Counter defined on the selected Item. Renaming it keeps this reference."
				value={counterUid}
				error={readStudioFormValidationErrorFn(validationIssues, "counterUid")}
				options={counters.map((counter) => ({
					id: counter.uid,
					label: counter.title || "Unnamed Counter",
					terms: [
						counter.uid,
						counter.title,
					],
				}))}
				displaySelectedLabel
				missingLabel={
					itemUid === "" ? "Choose an Item for this Counter" : "Missing Counter"
				}
				required
				placeholder="Choose a Counter…"
				emptyLabel={item === undefined ? "Choose an Item first" : "No Counters yet"}
				emptyIcon={Gauge}
				emptyDescription={
					item === undefined
						? "Choose the Item whose Counter you want to use."
						: "Add a Counter in this Item’s Logic → Counters section, then return here to choose it."
				}
				emptyAction={
					<ItemFormSectionLink
						itemUid={itemUid}
						sectionId="counters"
					>
						Open Counters
					</ItemFormSectionLink>
				}
				renderPreviewFn={() => <Gauge className="size-4 shrink-0 text-accent" />}
				onChangeFn={(uid) =>
					onChangeFn({
						target,
						counterUid: uid,
					})
				}
			/>
		</div>
	);
};
