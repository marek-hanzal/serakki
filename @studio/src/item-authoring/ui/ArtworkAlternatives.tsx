import { Layers3 } from "lucide-react";
import { ConditionControl } from "~studio/condition/ui/ConditionControl";
import type { FormValues } from "~studio/item-authoring/type/FormValues";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { useFormValidationFocus } from "~studio/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~studio/item-authoring/ui/useFormValidationIssues";
import { MaterialSelector } from "~studio/material-authoring/ui/MaterialSelector";
import { editStudioCollectionFn } from "~studio/studio-control/fn/editStudioCollectionFn";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioCollectionSelector } from "~studio/studio-control/ui/StudioCollectionSelector";

/** The ordinary collection and pickers edit one ordered list in the existing Item draft. */
export const ArtworkAlternatives = () => {
	const {
		value: { artwork, conditions },
		updateFn,
	} = useFormSession();
	const issues = useFormValidationIssues(artwork);
	const validationFocus = useFormValidationFocus(artwork.alternatives);
	const alternatives = artwork.alternatives ?? [];
	const editAlternativesFn = (
		edit: (
			current: NonNullable<FormValues["artwork"]["alternatives"]>,
		) => FormValues["artwork"]["alternatives"],
	) =>
		updateFn((current) => ({
			...current,
			artwork: {
				...current.artwork,
				alternatives: edit(current.artwork.alternatives ?? []),
			},
		}));
	const editAlternativeFn = (
		index: number,
		change: Partial<NonNullable<FormValues["artwork"]["alternatives"]>[number]>,
	) =>
		editAlternativesFn((current) =>
			current.map((alternative, candidate) =>
				candidate === index
					? {
							...alternative,
							...change,
						}
					: alternative,
			),
		);

	return (
		<StudioCollectionSelector
			dataUi="StudioArtworkAlternatives"
			label="Variants"
			count={alternatives.length}
			focusRequest={validationFocus}
			error={
				issues.find(({ path }) => path.length === 1 && path[0] === "alternatives")?.message
			}
			panel={{
				title: "Variants",
				entryTitle: "Variant",
				entryTitleFn: (index) => `Variant ${index + 1}`,
				openLabel: "View variants",
				openAction: "open artwork variants",
				createLabel: "Create variant",
				icon: Layers3,
			}}
			itemLabelFn={(index) =>
				`Variant ${index + 1} · ${conditions.find(({ uid }) => uid === alternatives[index]?.conditionUid)?.title || "Choose a Condition"}`
			}
			onAddFn={() =>
				editAlternativesFn((current) =>
					editStudioCollectionFn(current, {
						type: "append",
						value: {
							conditionUid: 0,
							materialUid: 0,
						},
					}),
				)
			}
			onMoveFn={(from, to) =>
				editAlternativesFn((current) =>
					editStudioCollectionFn(current, {
						type: "move",
						from,
						to,
					}),
				)
			}
			onRemoveFn={(index) =>
				editAlternativesFn((current) =>
					editStudioCollectionFn(current, {
						type: "remove",
						index,
					}),
				)
			}
		>
			{(index) => (
				<div
					className="grid min-w-0 gap-4"
					data-ui="StudioArtworkAlternative"
				>
					<ConditionControl
						label="Condition"
						value={alternatives[index]?.conditionUid ?? 0}
						onChangeFn={(conditionUid) =>
							editAlternativeFn(index, {
								conditionUid,
							})
						}
						error={readStudioFormValidationErrorFn(
							issues,
							"alternatives",
							index,
							"conditionUid",
						)}
					/>
					<MaterialSelector
						label="Material"
						value={alternatives[index]?.materialUid ?? 0}
						onChangeFn={(materialUid) =>
							editAlternativeFn(index, {
								materialUid,
							})
						}
						error={readStudioFormValidationErrorFn(
							issues,
							"alternatives",
							index,
							"materialUid",
						)}
					/>
				</div>
			)}
		</StudioCollectionSelector>
	);
};
