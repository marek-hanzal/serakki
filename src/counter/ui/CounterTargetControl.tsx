import { Gauge } from "lucide-react";
import { useContext, useState, type ReactNode } from "react";
import { match, P } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { CounterTargetSchema } from "~/counter/schema/CounterTargetSchema";
import { StudioItemReferenceControl } from "~/authoring-form/ui/StudioItemReferenceControl";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { QueryDistanceControl } from "~/production-authoring/ui/QueryDistanceControl";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { LineAuthoringContext } from "~/production-authoring/ui/LineAuthoringContext";
import { CounterOwnerEditLink } from "~/item-authoring/ui/CounterOwnerEditLink";
import { CounterDefinitionDetail } from "~/counter/ui/CounterDefinitionDetail";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { StudioClearButton } from "~/studio-control/ui/StudioClearButton";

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
	const authoring = useContext(LineAuthoringContext);
	const panels = useContext(StudioFormPanelsContext);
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
	const acceptedItem = project.config.itemById.get(itemUid);
	const item = itemUid === ownerItem?.uid ? ownerItem : acceptedItem;
	const counters = item?.counters ?? [];
	const isLocal = authoring?.selfItem?.uid === itemUid;
	const selectCounterFn = (uid: string) =>
		onChangeFn({
			target,
			counterUid: uid,
		});
	const counterIndex = counters.findIndex(({ uid }) => uid === counterUid);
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
			<StudioValueField
				as="fieldset"
				label="Counter"
				description="Choose a Counter defined on the selected Item. Renaming it keeps this reference."
				error={readStudioFormValidationErrorFn(validationIssues, "counterUid")}
				required
			>
				<div className="flex min-w-0 items-center gap-3">
					<div className="min-w-0 flex-1">
						{match({
							isLocal,
							acceptedItem,
							panels,
						})
							.with(
								{
									isLocal: true,
								},
								() =>
									authoring?.renderCounterPickerFn?.(counterUid, selectCounterFn),
							)
							.with(
								{
									acceptedItem: P.nonNullable,
									panels: P.nonNullable,
								},
								({ acceptedItem }) => (
									<StudioCollectionSelector
										key={itemUid}
										dataUi="StudioReferencedCounters"
										label="Counters"
										panel={{
											title: "Counters",
											entryTitle: "Counter",
											openLabel:
												counters[counterIndex]?.title || "Choose a Counter",
											openAction: "open counter selection",
											icon: Gauge,
										}}
										count={counters.length}
										initialSelectedIndex={Math.max(0, counterIndex)}
										itemLabelFn={(index) => counters[index].title}
										itemSearchTermsFn={(index) => [
											counters[index].uid,
										]}
										onEntrySelectFn={(index) =>
											selectCounterFn(counters[index].uid)
										}
									>
										{(index) => (
											<div className="grid gap-4">
												<CounterDefinitionDetail
													item={acceptedItem}
													counter={counters[index]}
												/>
												<CounterOwnerEditLink
													itemUid={itemUid}
													counterUid={counters[index].uid}
												/>
											</div>
										)}
									</StudioCollectionSelector>
								),
							)
							.otherwise(() => (
								<span className="text-sm text-muted">
									Choose the Item whose Counter you want to use.
								</span>
							))}
					</div>
					{counterUid === "" ? null : (
						<StudioClearButton
							data-action="clear counter"
							onClick={() => selectCounterFn("")}
						/>
					)}
				</div>
				{!isLocal && acceptedItem !== undefined && counters.length === 0 ? (
					<CounterOwnerEditLink itemUid={itemUid} />
				) : null}
			</StudioValueField>
		</div>
	);
};
