import { useState, type ReactNode } from "react";
import { match } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ExactItemTargetSchema } from "~/item-query/schema/ExactItemTargetSchema";
import { StudioItemReferenceControl } from "~/authoring-form/ui/StudioItemReferenceControl";
import { QueryDistanceControl } from "~/production-authoring/ui/QueryDistanceControl";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";

import { CounterPicker } from "~/counter/ui/CounterPicker";
import { Box, Search } from "lucide-react";

export namespace CounterTargetControl {
	export interface Value {
		readonly target: ExactItemTargetSchema.Type;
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
	validationIssues = [],
	onChangeFn,
}: CounterTargetControl.Value & {
	readonly ownerItem?: Pick<ItemSchema.Type, "uid" | "title" | "counters">;
	readonly selfItemUid?: string | null;
	readonly onSelfItemUidChangeFn?: (itemUid: string) => void;
	readonly description?: ReactNode;
	readonly validationIssues?: readonly StudioFormValidationIssue[];
	readonly onChangeFn: (value: CounterTargetControl.Value) => void;
}) => {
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
			({ itemUid }) => itemUid,
		)
		.exhaustive();
	const selectCounterFn = (uid: string) =>
		onChangeFn({
			target,
			counterUid: uid,
		});
	return (
		<div
			className="grid min-w-0 gap-4"
			data-ui="CounterTargetControl"
		>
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
									icon: Box,
									description: "Use the Counter on the Item running this action.",
								},
							]),
					{
						value: "query",
						label: "Selected Items",
						icon: Search,
						description:
							"Find the Counter on matching Items in the selected search area.",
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
										itemUid: "",
										distance: "any",
									},
						counterUid: "",
					})
				}
			/>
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
							emptyDescription="Select the Item whose Counter you want to use."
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
								value={current.itemUid}
								currentItem={ownerItem}
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"target",
									"itemUid",
								)}
								onChangeFn={(selectedItemUid) =>
									onChangeFn({
										target: {
											...current,
											itemUid: selectedItemUid,
										},
										counterUid: "",
									})
								}
							/>
							<QueryDistanceControl
								value={current.distance}
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"target",
									"distance",
								)}
								onChangeFn={(distance) =>
									onChangeFn({
										target: {
											...current,
											distance,
										},
										counterUid,
									})
								}
							/>
						</div>
					),
				)
				.exhaustive()}
			<CounterPicker
				value={counterUid}
				itemUid={itemUid}
				description="Choose a Counter defined on the selected Item. Renaming it keeps this reference."
				emptyLabel="Choose the Item whose Counter you want to use."
				error={readStudioFormValidationErrorFn(validationIssues, "counterUid")}
				onChangeFn={selectCounterFn}
			/>
		</div>
	);
};
