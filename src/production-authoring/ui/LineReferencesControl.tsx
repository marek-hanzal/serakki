import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { LineReferenceControl } from "~/production-authoring/ui/LineReferenceControl";
import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";

interface LineReferencesControlProps {
	readonly value: readonly string[];
	readonly lines: readonly ProductionDraft.Line[];
	readonly error?: string;
	readonly initialLineUid?: string;
	readonly onChangeFn: (value: string[]) => void;
}

/** Timer and depletion slots reference definitions without introducing per-slot production settings. */
export const LineReferencesControl = ({
	value,
	lines,
	error,
	initialLineUid,
	onChangeFn,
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
				value.findIndex((lineUid) => lineUid === initialLineUid),
			)}
			error={error}
			focusRequest={focusRequest}
			itemLabelFn={(index) =>
				lines.find(({ uid }) => uid === value[index])?.title || `Line ${index + 1}`
			}
			itemSearchTermsFn={(index) => [
				value[index] ?? "",
			]}
			onAddFn={() =>
				onChangeFn(
					editStudioCollectionFn(value, {
						type: "append",
						value: "",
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
						value={value[index] ?? ""}
						lines={lines.filter(
							({ uid }) => uid === value[index] || !value.includes(uid),
						)}
						error={readStudioFormValidationErrorFn(issues, index)}
						onChangeFn={(lineUid) =>
							onChangeFn(
								editStudioCollectionFn(value, {
									type: "replace",
									index,
									value: lineUid,
								}),
							)
						}
					/>
				</StudioFormCard>
			)}
		</StudioCollectionSelector>
	);
};
