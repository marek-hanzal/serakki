import { Effect } from "effect";
import { Workflow } from "lucide-react";
import { useContext } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import { readCapabilityRelatedTermsFn } from "~/item-authoring/fn/readCapabilityRelatedTermsFn";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { createLineFn } from "~/production-authoring/fn/createLineFn";
import { duplicateLineFn } from "~/production-authoring/fn/duplicateLineFn";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { LineFields } from "~/production-authoring/ui/LineFields";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioCollectionOption } from "~/studio-control/ui/StudioCollectionOption";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";

import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";

/** The owning draft authors the complete candidate and its selection metadata together. */
export const WeightedLinesControl = ({
	label = "Lines",
	inline = false,
	name,
	value,
	error,
	onChangeFn,
}: {
	readonly label?: string;
	readonly inline?: boolean;
	readonly name?: string;
	readonly value?: ProductionDraft.WeightedLine[];
	readonly error?: string;
	readonly onChangeFn: (value: ProductionDraft.WeightedLine[]) => void;
}) => {
	const project = useStudioProject();
	const { definitions, selection } = useLineAuthoring();
	const panels = useContext(StudioFormPanelsContext);
	const lines = value ?? [];
	const issues = useFormValidationIssues(value);
	const focusRequest = useFormValidationFocus(value);
	const selectedIndex = lines.findIndex(({ uid }) => uid === selection.lineUid);
	const freshUidFn = () =>
		RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx));
	const onEditFn = (edit: editStudioCollectionFn.Edit<ProductionDraft.WeightedLine>) =>
		onChangeFn(editStudioCollectionFn(lines, edit));
	return (
		<StudioCollectionSelector
			dataUi="StudioWeightedLines"
			label={label}
			panel={
				panels === undefined
					? undefined
					: {
							title: label,
							...(inline
								? {
										inline: true as const,
									}
								: {
										openLabel: `View ${label.toLowerCase()}`,
										openAction: `open ${label.toLowerCase()}`,
									}),
							entryTitle: "Line",
							createLabel: "Create Line",
							icon: Workflow,
							initialOpen: selectedIndex >= 0,
						}
			}
			count={lines.length}
			initialSelectedIndex={Math.max(0, selectedIndex)}
			error={error}
			focusRequest={focusRequest}
			itemLabelFn={(index) => lines[index].title || `Line ${index + 1}`}
			itemSearchTermsFn={(index) => [
				lines[index].uid,
				lines[index].description ?? "",
			]}
			itemRelatedSearchTermsFn={(index) => {
				const line = lines[index];
				const { available } = line;
				return readCapabilityRelatedTermsFn(
					line,
					project.config,
					definitions,
					available === undefined
						? []
						: [
								available,
							],
				);
			}}
			renderItemContentFn={(index, label) => (
				<StudioCollectionOption
					label={label}
					icon={Workflow}
					details={`Weight ${lines[index].weight}`}
				>
					<span className="truncate text-xs text-subtle">{lines[index].description}</span>
				</StudioCollectionOption>
			)}
			onAddFn={() =>
				onEditFn({
					type: "append",
					value: {
						...createLineFn("", "", freshUidFn()),
						weight: 1,
					},
				})
			}
			onDuplicateFn={(index) =>
				onEditFn({
					type: "duplicate",
					index,
					copyFn: (candidate) => duplicateLineFn(candidate, freshUidFn()),
				})
			}
			onMoveFn={(from, to) =>
				onEditFn({
					type: "move",
					from,
					to,
				})
			}
			onRemoveFn={(index) =>
				onEditFn({
					type: "remove",
					index,
				})
			}
		>
			{(index) => {
				const candidate = lines[index];
				const replaceFn = (value: ProductionDraft.WeightedLine) =>
					onEditFn({
						type: "replace",
						index,
						value,
					});
				return (
					<LineFields
						label={null}
						value={candidate}
						name={name}
						selectionFields={
							<>
								<ConditionControl
									label="Available"
									optional
									value={candidate.available}
									error={readStudioFormValidationErrorFn(
										issues,
										index,
										"available",
									)}
									description="Include this candidate when the selected Condition passes. Inputs must still be ready."
									onChangeFn={(available) =>
										replaceFn({
											...candidate,
											available,
										})
									}
								/>
								<StudioNumberControl
									label="Weight"
									clearLabel="Clear"
									min={1}
									max={999}
									value={candidate.weight}
									description="Relative chance among the ready Lines in this pool. A weight of 3 is three times as likely as 1."
									error={readStudioFormValidationErrorFn(issues, index, "weight")}
									onChangeFn={(weight) =>
										replaceFn({
											...candidate,
											weight,
										})
									}
								/>
							</>
						}
						onChangeFn={(change) =>
							replaceFn({
								...candidate,
								...change,
							})
						}
					/>
				);
			}}
		</StudioCollectionSelector>
	);
};
