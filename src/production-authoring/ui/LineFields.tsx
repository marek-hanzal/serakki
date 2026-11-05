import { Markdown } from "~/ui/ui/Markdown";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { StudioTextAreaControl } from "~/studio-control/ui/StudioTextAreaControl";
import { LineConditionFields } from "~/production-line/constant/LineConditionFields";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { InputsControl } from "~/production-authoring/ui/InputsControl";
import { OutcomeControl } from "~/production-authoring/ui/OutcomeControl";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { useMemo } from "react";
import { LineAuthoringContext } from "~/production-authoring/ui/LineAuthoringContext";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";

/** The owning Item or Space draft controls the same atemporal Line fields. */
export const LineFields = ({
	value,
	label,
	name = "line",
	onChangeFn,
}: {
	readonly value: ProductionDraft.Line;
	readonly label?: string | null;
	readonly name?: string;
	readonly onChangeFn: (line: ProductionDraft.Line) => void;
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
								...value,
								title,
							})
						}
					/>
					<StudioTextAreaControl
						label="Description"
						name={`${name}.description`}
						value={value.description ?? ""}
						required={false}
						resizable={false}
						rows={4}
						onChangeFn={(description) =>
							onChangeFn({
								...value,
								description,
							})
						}
					/>
				</div>
			</StudioFormCard>
			<StudioFormCard>
				<StudioFormSectionDivider
					title="Conditions"
					description="Enable must pass and Disable must fail wherever this owner uses the Line."
				/>
				<div className="grid grid-cols-2 items-start gap-4">
					{LineConditionFields.map((field) => (
						<ConditionControl
							key={field}
							label={field === "enable" ? "Enable" : "Disable"}
							value={value[field]}
							error={readStudioFormValidationErrorFn(issues, field)}
							onChangeFn={(uid) =>
								onChangeFn({
									...value,
									[field]: uid,
								})
							}
						/>
					))}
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
								...value,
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
									sets. Inputs and all selected Outcomes settle in the same
									attempt.
								</Markdown>
							}
						/>
						<OutcomeControl
							value={value.outcome}
							onChangeFn={(outcome) =>
								onChangeFn({
									...value,
									outcome,
								})
							}
						/>
					</section>
				</StudioRootCard>
			</LineAuthoringContext>
		</div>
	);
};
