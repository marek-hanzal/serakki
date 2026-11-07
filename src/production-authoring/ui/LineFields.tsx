import { Markdown } from "~/ui/ui/Markdown";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { StudioTextAreaControl } from "~/studio-control/ui/StudioTextAreaControl";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { InputsControl } from "~/production-authoring/ui/InputsControl";
import { OutcomeControl } from "~/production-authoring/ui/OutcomeControl";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { type ReactNode, useMemo } from "react";
import { LineAuthoringContext } from "~/production-authoring/ui/LineAuthoringContext";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";

export namespace LineFields {
	export type Change = Partial<Omit<ProductionDraft.Line, "uid">>;
}

/** Production owns these recipe fields; the Item draft owns their edits. */
export const LineFields = ({
	value,
	label,
	name = "line",
	selectionFields,
	initialOutcomesOpen,
	onChangeFn,
}: {
	readonly value: ProductionDraft.Line;
	readonly label?: string | null;
	readonly name?: string;
	readonly selectionFields?: ReactNode;
	readonly initialOutcomesOpen?: boolean;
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
						<OutcomeControl
							value={value.outcome}
							initialOpen={initialOutcomesOpen}
							onChangeFn={(outcome) =>
								onChangeFn({
									outcome,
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
