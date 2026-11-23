import { Markdown } from "~/primitive/ui/Markdown";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { StudioTextAreaControl } from "~studio/studio-control/ui/StudioTextAreaControl";
import { StudioFormCard } from "~studio/studio-control/ui/StudioFormCard";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { InputsControl } from "~studio/production-authoring/ui/InputsControl";
import { OutcomeControl } from "~studio/production-authoring/ui/OutcomeControl";
import { useFormValidationIssues } from "~studio/item-authoring/ui/useFormValidationIssues";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";
import { match } from "ts-pattern";

export namespace LineFields {
	export type Change = Partial<Omit<ProductionDraft.Line, "uid">>;
}

/** Production owns these recipe fields; the Item draft owns their edits. */
export const LineFields = ({
	value,
	onChangeFn,
}: {
	readonly value: ProductionDraft.Line;
	readonly onChangeFn: (change: LineFields.Change) => void;
}) => {
	const issues = useFormValidationIssues(value);
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="LineFields"
		>
			<StudioFormCard>
				<div className="grid min-w-0 gap-4">
					<StudioTextControl
						label="Name"
						name="production.title"
						clearLabel="Clear"
						value={value.title}
						error={readStudioFormValidationErrorFn(issues, "title")}
						onChangeFn={(title) =>
							onChangeFn({
								title,
							})
						}
					/>
				</div>
			</StudioFormCard>
			<StudioRootCard
				className="min-w-0 gap-[var(--ak-viewport-gap)]"
				dataUi="StudioFormCard"
			>
				<FormSectionDivider title="Inputs and outcomes" />
				<InputsControl
					value={value.input}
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
			<StudioFormCard>
				<StudioTextAreaControl
					label="Description"
					name="production.description"
					value={value.description ?? ""}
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
