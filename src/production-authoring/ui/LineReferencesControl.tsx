import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { LineReferenceControl } from "~/production-authoring/ui/LineReferenceControl";
import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import type { LineReferenceSchema } from "~/production-line/schema/LineReferenceSchema";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { Markdown } from "~/ui/ui/Markdown";
import { ConditionControl } from "~/condition/ui/ConditionControl";

interface LineReferencesControlProps {
	readonly value: readonly LineReferenceSchema.Type[];
	readonly lines: readonly ProductionDraft.Line[];
	readonly error?: string;
	readonly initialLineUid?: string;
	readonly onChangeFn: (value: LineReferenceSchema.Type[]) => void;
	readonly onRemoveEmptyFn?: () => void;
}

/** Each immediate consumer owns the relative chance of its local Line references. */
export const LineReferencesControl = ({
	value,
	lines,
	error,
	initialLineUid,
	onChangeFn,
	onRemoveEmptyFn,
}: LineReferencesControlProps) => {
	const issues = useFormValidationIssues(value);
	const focusRequest = useFormValidationFocus(value);
	return (
		<StudioCollectionSelector
			dataUi="StudioLineReferencesCollection"
			label="Lines"
			navigationCard
			count={value.length}
			initialSelectedIndex={Math.max(
				0,
				value.findIndex(({ lineUid }) => lineUid === initialLineUid),
			)}
			error={error}
			focusRequest={focusRequest}
			onRemoveEmptyFn={onRemoveEmptyFn}
			itemLabelFn={(index) =>
				lines.find(({ uid }) => uid === value[index]?.lineUid)?.title || `Line ${index + 1}`
			}
			itemSearchTermsFn={(index) => [
				value[index]?.lineUid ?? "",
			]}
			onAddFn={() =>
				onChangeFn(
					editStudioCollectionFn(value, {
						type: "append",
						value: {
							lineUid: "",
							weight: 1,
						},
					}),
				)
			}
			onMoveFn={(from, to) =>
				onChangeFn(
					editStudioCollectionFn(value, {
						type: "move",
						from,
						to,
					}),
				)
			}
			onRemoveFn={(index) =>
				onChangeFn(
					editStudioCollectionFn(value, {
						type: "remove",
						index,
					}),
				)
			}
		>
			{(index) => (
				<StudioFormCard>
					<LineReferenceControl
						value={value[index].lineUid}
						lines={lines.filter(
							({ uid }) =>
								uid === value[index].lineUid ||
								!value.some(({ lineUid }) => lineUid === uid),
						)}
						error={readStudioFormValidationErrorFn(issues, index, "lineUid")}
						onChangeFn={(lineUid) =>
							onChangeFn(
								editStudioCollectionFn(value, {
									type: "replace",
									index,
									value: {
										...value[index],
										lineUid,
									},
								}),
							)
						}
					/>
					<ConditionControl
						label="Available"
						optional
						value={value[index].available}
						error={readStudioFormValidationErrorFn(issues, index, "available")}
						description="Include this candidate only when the selected Condition passes. Without a Condition it is always available. Inputs must still be ready."
						onChangeFn={(available) =>
							onChangeFn(
								editStudioCollectionFn(value, {
									type: "replace",
									index,
									value: {
										...value[index],
										available,
									},
								}),
							)
						}
					/>
					<StudioNumberControl
						label="Weight"
						clearLabel="Clear"
						required
						min={1}
						max={999}
						value={value[index].weight}
						description={
							<Markdown>
								Relative chance among this list's available Lines. A Weight of **3**
								is three times as likely as **1**. The same Line can have a
								different Weight in another list.
							</Markdown>
						}
						error={readStudioFormValidationErrorFn(issues, index, "weight")}
						onChangeFn={(weight) =>
							onChangeFn(
								editStudioCollectionFn(value, {
									type: "replace",
									index,
									value: {
										...value[index],
										weight,
									},
								}),
							)
						}
					/>
				</StudioFormCard>
			)}
		</StudioCollectionSelector>
	);
};
