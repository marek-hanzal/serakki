import { Effect } from "effect";
import { Workflow } from "lucide-react";
import { useContext } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import { readCapabilityRelatedTermsFn } from "~/item-authoring/fn/readCapabilityRelatedTermsFn";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { createLineFn } from "~/production-authoring/fn/createLineFn";
import { duplicateLineFn } from "~/production-authoring/fn/duplicateLineFn";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { LineFields } from "~/production-authoring/ui/LineFields";
import { SelectorControl } from "~/production-authoring/ui/SelectorControl";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioClearButton } from "~/studio-control/ui/StudioClearButton";
import { StudioCollectionOption } from "~/studio-control/ui/StudioCollectionOption";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";

const BranchLines = ({
	branch,
	value,
	error,
	onChangeFn,
}: {
	readonly branch: "dragged" | "receiver";
	readonly value?: ProductionDraft.InteractionCandidate[];
	readonly error?: string;
	readonly onChangeFn: (value: ProductionDraft.InteractionCandidate[] | undefined) => void;
}) => {
	const { project, lineUid, form } = useFormSession();
	const panels = useContext(StudioFormPanelsContext);
	const lines = value ?? [];
	const issues = useFormValidationIssues(value);
	const focusRequest = useFormValidationFocus(value);
	const selectedIndex = lines.findIndex(({ line }) => line.uid === lineUid);
	const label = branch === "dragged" ? "Dragged Item" : "Target Item";
	const listLabel = branch === "dragged" ? "Dragged Lines" : "Target Lines";
	const action = branch === "dragged" ? "dragged" : "target";
	const freshUidFn = () =>
		RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx));
	const onEditFn = (edit: editStudioCollectionFn.Edit<ProductionDraft.InteractionCandidate>) => {
		const next = editStudioCollectionFn(lines, edit);
		onChangeFn(next.length === 0 ? undefined : next);
	};
	return (
		<StudioFormCard>
			<StudioFormSectionDivider title={label} />
			<div className="grid min-w-0 grid-cols-[1fr_auto] items-start gap-2">
				<StudioCollectionSelector
					dataUi="StudioInteractionLines"
					label={listLabel}
					panel={
						panels === undefined
							? undefined
							: {
									title: listLabel,
									openLabel: `View ${action} lines`,
									openAction: `open ${action} lines`,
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
					itemLabelFn={(index) => lines[index].line.title || `Line ${index + 1}`}
					itemSearchTermsFn={(index) => [
						lines[index].line.uid,
						lines[index].line.description ?? "",
					]}
					itemRelatedSearchTermsFn={(index) => {
						const { line, available } = lines[index];
						return readCapabilityRelatedTermsFn(
							line,
							project.config,
							form.state.values,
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
							<span className="truncate text-xs text-subtle">
								{lines[index].line.description}
							</span>
						</StudioCollectionOption>
					)}
					onAddFn={() =>
						onEditFn({
							type: "append",
							value: {
								line: createLineFn("", "", freshUidFn()),
								weight: 1,
							},
						})
					}
					onDuplicateFn={(index) =>
						onEditFn({
							type: "duplicate",
							index,
							copyFn: (candidate) => ({
								...candidate,
								line: duplicateLineFn(candidate.line, freshUidFn()),
							}),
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
						const replaceFn = (value: ProductionDraft.InteractionCandidate) =>
							onEditFn({
								type: "replace",
								index,
								value,
							});
						return (
							<>
								<StudioFormCard>
									<ConditionControl
										label="Available"
										optional
										value={candidate.available}
										error={readStudioFormValidationErrorFn(
											issues,
											index,
											"available",
										)}
										description="Include this candidate when the selected Condition passes for this participant. Inputs must still be ready."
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
										description="Relative chance among this participant's ready Lines. A weight of 3 is three times as likely as 1."
										error={readStudioFormValidationErrorFn(
											issues,
											index,
											"weight",
										)}
										onChangeFn={(weight) =>
											replaceFn({
												...candidate,
												weight,
											})
										}
									/>
								</StudioFormCard>
								<LineFields
									label={null}
									value={candidate.line}
									name="interaction.line"
									onChangeFn={(line) =>
										replaceFn({
											...candidate,
											line,
										})
									}
								/>
							</>
						);
					}}
				</StudioCollectionSelector>
				{value?.length === 0 ? (
					<StudioClearButton
						data-action={`clear empty ${action} lines`}
						title="Clear empty branch"
						onClick={() => onChangeFn(undefined)}
					/>
				) : null}
			</div>
		</StudioFormCard>
	);
};

/** Each participant branch owns its weighted recipes and evaluates them with its exact Self. */
export const InteractionField = ({
	interaction,
	onChangeFn,
}: {
	readonly interaction: ProductionDraft.Interaction;
	readonly onChangeFn: (interaction: ProductionDraft.Interaction) => void;
}) => {
	const issues = useFormValidationIssues(interaction);
	return (
		<div
			className="grid gap-4"
			data-ui="InteractionField"
		>
			<StudioFormCard>
				<SelectorControl
					label={interaction.on === "apply" ? "Apply to" : "Receive from"}
					value={interaction.selector}
					error={readStudioFormValidationErrorFn(issues, "selector")}
					onChangeFn={(selector) =>
						onChangeFn({
							...interaction,
							selector,
						})
					}
				/>
				<ConditionControl
					label="Available"
					optional
					value={interaction.available}
					error={readStudioFormValidationErrorFn(issues, "available")}
					description="Allow this entire interaction when the selected Condition passes for its owning Item. A failed Condition rejects the selected interaction."
					onChangeFn={(available) =>
						onChangeFn({
							...interaction,
							available,
						})
					}
				/>
			</StudioFormCard>
			{(
				[
					"dragged",
					"receiver",
				] as const
			).map((branch) => (
				<BranchLines
					key={branch}
					branch={branch}
					value={interaction[branch]}
					error={readStudioFormValidationErrorFn(issues, branch)}
					onChangeFn={(value) => {
						const { [branch]: _, ...rest } = interaction;
						onChangeFn(
							value === undefined
								? rest
								: {
										...rest,
										[branch]: value,
									},
						);
					}}
				/>
			))}
		</div>
	);
};
