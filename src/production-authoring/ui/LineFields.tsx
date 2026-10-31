import { Markdown } from "~/ui/ui/Markdown";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { LineConditionFields } from "~/production-line/constant/LineConditionFields";
import { StudioForm } from "~/authoring-form/ui/StudioForm";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { InputsControl } from "~/production-authoring/ui/InputsControl";
import { OutcomeControl } from "~/production-authoring/ui/OutcomeControl";
import { ResourceReferenceControl } from "~/authoring-form/ui/ResourceReferenceControl";
import { ConditionControl } from "~/condition/ui/ConditionControl";

const defaultLine: ProductionDraft.Line = {
	uid: "",
	title: "",
	description: "",
	weight: 1,
	enable: "",
	disable: "",
	input: [],
};

const conditionFields = {
	enable: {
		label: "Enable",
		description: "This Condition must pass for this Line to run.",
	},
	disable: {
		label: "Disable",
		description: "This Condition prevents this Line from running when it passes.",
	},
} as const;

const defaultLineFieldsProps: {
	readonly label?: string | null;
} = {};

/** Authors a reusable local definition independently of its Production or timer bindings. */
export const LineFields = StudioForm.withFieldGroup({
	defaultValues: defaultLine,
	props: defaultLineFieldsProps,
	render: ({ group, label }) => (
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
				<div className="grid grid-cols-2 items-stretch gap-4">
					<div className="grid content-start gap-3">
						<group.AppField name="title">
							{(field) => (
								<StudioTextControl
									label="Name"
									clearLabel="Clear"
									name={field.name}
									value={field.state.value}
									error={readStudioFieldErrorFn(field.state.meta.errors)}
									onBlurFn={field.handleBlur}
									onChangeFn={field.handleChange}
								/>
							)}
						</group.AppField>
						<group.AppField name="artwork">
							{(field) => (
								<ResourceReferenceControl
									label="Artwork"
									clearLabel="Clear"
									emptyLabel="No artwork matches this search."
									resourceType="artwork"
									optional
									value={field.state.value ?? ""}
									error={readStudioFieldErrorFn(field.state.meta.errors)}
									onBlurFn={field.handleBlur}
									onChangeFn={(value) => field.handleChange(value || undefined)}
								/>
							)}
						</group.AppField>
						<group.AppField name="weight">
							{(field) => (
								<field.NumberField
									label="Weight"
									min={1}
									max={999}
									description={
										<Markdown>
											{
												"Relative chance when a timer or Item ending chooses between available Lines. A Weight of 3 is three times as likely as 1. Production bindings are selected directly and do not use this weight."
											}
										</Markdown>
									}
								/>
							)}
						</group.AppField>
					</div>
					<group.AppField name="description">
						{(field) => (
							<field.TextAreaField
								label="Description"
								optional
								fill
							/>
						)}
					</group.AppField>
				</div>
			</StudioFormCard>
			<StudioFormCard>
				<StudioFormSectionDivider
					title="Conditions"
					description={
						<Markdown>
							{
								"**Enable** must pass and **Disable** must fail. These requirements belong to the Line and apply wherever this Item uses it."
							}
						</Markdown>
					}
				/>
				<div className="grid grid-cols-2 items-start gap-4">
					{LineConditionFields.map((name) => (
						<group.AppField
							key={name}
							name={name}
						>
							{(field) => (
								<ConditionControl
									label={conditionFields[name].label}
									description={conditionFields[name].description}
									value={field.state.value}
									error={readStudioFieldErrorFn(field.state.meta.errors)}
									onBlurFn={field.handleBlur}
									onChangeFn={field.handleChange}
								/>
							)}
						</group.AppField>
					))}
				</div>
			</StudioFormCard>
			<StudioRootCard
				className="min-w-0 gap-[var(--ak-viewport-gap)]"
				dataUi="StudioFormCard"
			>
				<div>
					<StudioFormSectionDivider title="Inputs and outcomes" />
				</div>
				<div className="min-w-0">
					<group.Subscribe selector={(state) => state.values.input}>
						{(input) => (
							<InputsControl
								value={input}
								onChangeFn={(next) => group.setFieldValue("input", next)}
							/>
						)}
					</group.Subscribe>
				</div>
				<div className="min-w-0">
					<group.Subscribe selector={(state) => state.values.outcome}>
						{(outcome) => (
							<section className="grid min-w-0 content-start gap-3">
								<StudioFormSectionDivider
									description={
										<Markdown>
											Choose what happens when this job finishes. Use one
											outcome set for the usual result, or add several sets
											for alternatives. Weights choose an available set; its
											rolls then decide which results happen.
										</Markdown>
									}
									title="Outcomes"
									variant="secondary"
								/>
								<OutcomeControl
									value={outcome}
									onChangeFn={(next) => group.setFieldValue("outcome", next)}
								/>
							</section>
						)}
					</group.Subscribe>
				</div>
			</StudioRootCard>
		</div>
	),
});
