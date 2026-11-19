import { Markdown } from "~studio/ui/ui/Markdown";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { StudioTextAreaControl } from "~studio/studio-control/ui/StudioTextAreaControl";
import { StudioFormCard } from "~studio/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~studio/studio-control/ui/StudioFormSectionDivider";
import { InputsControl } from "~studio/production-authoring/ui/InputsControl";
import { OutcomeControl } from "~studio/production-authoring/ui/OutcomeControl";
import { useFormValidationIssues } from "~studio/item-authoring/ui/useFormValidationIssues";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { type ReactNode, useMemo } from "react";
import { LineAuthoringContext } from "~studio/production-authoring/ui/LineAuthoringContext";
import { useLineAuthoring } from "~studio/production-authoring/ui/useLineAuthoring";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";
import { match } from "ts-pattern";

export namespace LineFields {
	export type Change = Partial<Omit<ProductionDraft.Line, "uid">>;
}

/** Production owns these recipe fields; the Item draft owns their edits. */
export const LineFields = ({
	value,
	label,
	name = "line",
	selectionFields,
	onChangeFn,
}: {
	readonly value: ProductionDraft.Line;
	readonly label?: string | null;
	readonly name?: string;
	readonly selectionFields?: ReactNode;
	readonly onChangeFn: (change: LineFields.Change) => void;
}) => {
	const issues = useFormValidationIssues(value);
	const authoring = useLineAuthoring();
	const lineAuthoring = useMemo(
		() => ({
			...authoring,
			lineUid: value.uid,
		}),
		[
			authoring,
			value.uid,
		],
	);
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="LineFields"
		>
			<StudioFormCard>
				{label === null ? null : (
					<StudioFormSectionDivider
						title={label ?? "Line"}
						variant="secondary"
					/>
				)}
				<div className="grid min-w-0 gap-4">
					<StudioTextControl
						label="Name"
						name={`${name}.title`}
						clearLabel="Clear"
						value={value.title}
						error={readStudioFormValidationErrorFn(issues, "title")}
						onChangeFn={(title) =>
							onChangeFn({
								title,
							})
						}
					/>
					{selectionFields}
				</div>
			</StudioFormCard>
			<LineAuthoringContext value={lineAuthoring}>
				<StudioRootCard
					className="min-w-0 gap-[var(--ak-viewport-gap)]"
					dataUi="StudioFormCard"
				>
					<StudioFormSectionDivider title="Inputs and outcomes" />
					<InputsControl
						value={value.input}
						onChangeFn={(input) =>
							onChangeFn({
								input,
							})
						}
					/>
					<section className="grid min-w-0 content-start gap-3">
						<StudioFormSectionDivider
							title="Outcomes"
							variant="secondary"
							description={
								<Markdown>
									Apply direct outcomes, check chance rolls, or choose weighted
									sets. Production pays inputs atomically at Job start. All
									selected Outcomes settle atomically at completion. Blocked
									output retains the paid Job without charging inputs again.
								</Markdown>
							}
						/>
						<StudioChoiceControl
							label="Outcome plan"
							description="Changing the plan type starts an empty plan."
							value={value.outcome.type}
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
								if (type === value.outcome.type) return;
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
							value={value.outcome}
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
			</LineAuthoringContext>
			<StudioFormCard>
				<StudioTextAreaControl
					label="Description"
					name={`${name}.description`}
					value={value.description ?? ""}
					required={false}
					resizable={false}
					rows={4}
					onChangeFn={(description) =>
						onChangeFn({
							description,
						})
					}
				/>
			</StudioFormCard>
		</div>
	);
};
