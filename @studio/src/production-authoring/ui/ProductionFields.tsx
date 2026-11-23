// long-file: 253 lines; one Production Line form: recipe name, inputs, Outcome plan, description, timing and gates edit one Line draft.
import { ResourceReferenceControl } from "~studio/authoring-form/ui/ResourceReferenceControl";
import { EyeOff, List } from "lucide-react";
import { Markdown } from "~/primitive/ui/Markdown";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import { useFormValidationIssues } from "~studio/item-authoring/ui/useFormValidationIssues";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";
import { StudioDurationControl } from "~studio/studio-control/ui/StudioDurationControl";
import { ConditionControl } from "~studio/condition/ui/ConditionControl";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { StudioTextAreaControl } from "~studio/studio-control/ui/StudioTextAreaControl";
import { InputsControl } from "~studio/production-authoring/ui/InputsControl";
import { OutcomeControl } from "~studio/production-authoring/ui/OutcomeControl";
import { match } from "ts-pattern";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";

export namespace ProductionFields {
	export type Change = Partial<Omit<ProductionDraft.Production, "uid">>;
}

/** Edits one Production Line recipe and its timing and gates; the Item draft owns the edits. */
export const ProductionFields = ({
	line,
	onChangeFn,
}: {
	readonly line: ProductionDraft.Production;
	readonly onChangeFn: (change: ProductionFields.Change) => void;
}) => {
	const issues = useFormValidationIssues(line);
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="ProductionFields"
		>
			<StudioRootCard dataUi="StudioFormCard">
				<div className="grid min-w-0 gap-4">
					<StudioTextControl
						label="Name"
						name="production.title"
						clearLabel="Clear"
						value={line.title}
						error={readStudioFormValidationErrorFn(issues, "title")}
						onChangeFn={(title) =>
							onChangeFn({
								title,
							})
						}
					/>
				</div>
			</StudioRootCard>
			<StudioRootCard
				className="min-w-0 gap-[var(--ak-viewport-gap)]"
				dataUi="StudioFormCard"
			>
				<FormSectionDivider title="Inputs and outcomes" />
				<InputsControl
					value={line.input}
					onChangeFn={(input) =>
						onChangeFn({
							input,
						})
					}
				/>
				<section className="grid min-w-0 content-start gap-3">
					<FormSectionDivider
						title="Outcomes"
						variant="secondary"
						description={
							<Markdown>
								Apply direct outcomes, check chance rolls, or choose weighted sets.
								Production pays inputs atomically at Job start. All selected
								Outcomes settle atomically at completion. Blocked output retains the
								paid Job without charging inputs again.
							</Markdown>
						}
					/>
					<StudioChoiceControl
						label="Outcome plan"
						description="Changing the plan type starts an empty plan."
						value={line.outcome.type}
						options={[
							{
								value: "sequence",
								label: "Direct outcomes",
							},
							{
								value: "roll",
								label: "Rolls",
							},
							{
								value: "roll-set",
								label: "Weighted sets",
							},
						]}
						onChangeFn={(type) => {
							if (type === line.outcome.type) return;
							onChangeFn({
								outcome: match(type)
									.returnType<ProductionDraft.OutcomeTable>()
									.with("sequence", () => ({
										type: "sequence",
										outcome: [],
									}))
									.with("roll", () => ({
										type: "roll",
										roll: [],
									}))
									.with("roll-set", () => ({
										type: "roll-set",
										sets: [],
									}))
									.exhaustive(),
							});
						}}
					/>
					<OutcomeControl
						value={line.outcome}
						onChangeFn={(outcome) =>
							onChangeFn({
								outcome: outcome ?? {
									type: "sequence",
									outcome: [],
								},
							})
						}
					/>
				</section>
			</StudioRootCard>
			<StudioRootCard dataUi="StudioFormCard">
				<StudioTextAreaControl
					label="Description"
					name="production.description"
					value={line.description ?? ""}
					rows={4}
					onChangeFn={(description) =>
						onChangeFn({
							description,
						})
					}
				/>
			</StudioRootCard>
			<StudioRootCard dataUi="StudioFormCard">
				<FormSectionDivider title="Production Line" />
				<div className="grid gap-4">
					<ResourceReferenceControl
						label="Artwork"
						clearLabel="Clear"
						emptyLabel="No artwork matches this search."
						resourceType="artwork"
						optional
						value={line.artwork ?? 0}
						error={readStudioFormValidationErrorFn(issues, "artwork")}
						onChangeFn={(artwork) =>
							onChangeFn({
								artwork: artwork || undefined,
							})
						}
					/>
				</div>
				<div className="grid grid-cols-2 items-start gap-4">
					<div className="grid min-w-0 gap-2">
						<StudioDurationControl
							label="Duration (mm:ss)"
							name="production.runtimeMs"
							min={0}
							step={100}
							description="Fixed work time captured at start. All Jobs finish on an eligible simulation step, including 00:00. Run while controls pause and resume."
							value={line.runtimeMs}
							error={readStudioFormValidationErrorFn(issues, "runtimeMs")}
							onChangeFn={(runtimeMs) =>
								onChangeFn({
									runtimeMs,
								})
							}
						/>
					</div>
					<StudioChoiceControl
						label="Interface"
						value={line.ui}
						error={readStudioFormValidationErrorFn(issues, "ui")}
						onChangeFn={(ui) =>
							onChangeFn({
								ui,
							})
						}
						options={[
							{
								value: "default",
								label: "Detailed",
								icon: List,
								description: "Show the Line's inputs.",
							},
							{
								value: "simple",
								label: "Simple",
								icon: EyeOff,
								description:
									"Hide inputs while keeping work controls and requirements.",
							},
						]}
						description={
							<Markdown>
								{
									"**Detailed** shows the Line's inputs. **Simple** keeps the work controls visible and hides the inputs. The requirements still apply."
								}
							</Markdown>
						}
					/>
				</div>
			</StudioRootCard>
			<StudioRootCard dataUi="StudioFormCard">
				<ConditionControl
					label="Available"
					optional
					value={line.available}
					error={readStudioFormValidationErrorFn(issues, "available")}
					onChangeFn={(available) =>
						onChangeFn({
							available,
						})
					}
					description="Required to start this recipe."
				/>
				<ConditionControl
					label="Run while"
					optional
					value={line.runWhile}
					error={readStudioFormValidationErrorFn(issues, "runWhile")}
					onChangeFn={(runWhile) =>
						onChangeFn({
							runWhile,
						})
					}
					description="Required to start and continue work. Work pauses while this condition is false."
				/>
				<ConditionControl
					label="Visible"
					optional
					value={line.visible}
					error={readStudioFormValidationErrorFn(issues, "visible")}
					onChangeFn={(visible) =>
						onChangeFn({
							visible,
						})
					}
					description="Show this Line when the selected Condition passes. Without a Condition it is always visible. Visibility never pauses work."
				/>
			</StudioRootCard>
		</div>
	);
};
