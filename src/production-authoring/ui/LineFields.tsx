import { Markdown } from "~/ui/ui/Markdown";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { Star } from "lucide-react";
import { useCallback, useMemo } from "react";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";

import { LineTriggerEnumSchema } from "~/production-line/schema/LineTriggerEnumSchema";
import { LineConditionFields } from "~/production-line/constant/LineConditionFields";
import { StudioForm } from "~/authoring-form/ui/StudioForm";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";

import { InputsControl } from "~/production-authoring/ui/InputsControl";
import { OutcomeControl } from "~/production-authoring/ui/OutcomeControl";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { StudioBooleanToggleGroup } from "~/studio-control/ui/StudioBooleanToggleGroup";
import { ResourceReferenceControl } from "~/authoring-form/ui/ResourceReferenceControl";
import { LineInfluencesControl } from "~/production-authoring/ui/LineInfluencesControl";
import { RuleSummary } from "~/rule/ui/RuleSummary";
import type { StudioSearchOption } from "~/studio-control/type/StudioSearchOption";
import { Tooltip } from "~/ui/ui/Tooltip";

const defaultLine: ProductionDraft.Line = {
	uid: "",
	title: "",
	ui: "default",
	description: "",
	trigger: "manual",
	default: false,
	weight: 1,
	show: "",
	hide: "",
	enable: "",
	disable: "",
	runtimeMs: 0,
	input: [],
};

const conditionFields = {
	enable: {
		label: "Enable",
		description:
			"This Condition must pass before the line can run. Disable can still prevent it.",
	},
	disable: {
		label: "Disable",
		description: "When this Condition passes, the line cannot run, even if Enable passes.",
	},
	show: {
		label: "Show",
		description:
			"This Condition must pass for players to see the line. Hide can still conceal it.",
	},
	hide: {
		label: "Hide",
		description: "When this Condition passes, the line is hidden, even if Show passes.",
	},
} as const;

const defaultLineFieldsProps: {
	readonly label?: string | null;
	readonly onMarkerChangeFn: (value: boolean) => void;
} = {
	onMarkerChangeFn: () => {
		throw new Error("Line marker handler is missing.");
	},
};

/** A Line binds named Conditions; nested outcomes retain their own inline action rules. */
export const LineFields = StudioForm.withFieldGroup({
	defaultValues: defaultLine,
	props: defaultLineFieldsProps,
	render: ({ group, label, onMarkerChangeFn }) => {
		const project = useStudioProject();
		const conditionOptions = useMemo(
			() =>
				project.config.conditions.map((condition) => ({
					id: condition.uid,
					label: condition.title,
					terms: [
						condition.uid,
						condition.title,
					],
				})),
			[
				project.config.conditions,
			],
		);
		const renderConditionOptionFn = useCallback(
			(option: StudioSearchOption) => {
				const title = (
					<span className="block min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
						{option.label}
					</span>
				);
				const condition = project.config.conditions.find(({ uid }) => uid === option.id);
				if (condition === undefined) return title;
				return (
					<Tooltip
						placement="right-start"
						contentClassName="z-60 w-128"
						content={
							<div
								className="grid gap-2"
								data-ui="ConditionOptionPreview"
							>
								<p className="text-sm font-semibold text-foreground">
									{condition.title}
								</p>
								<RuleSummary
									condition={condition}
									wrap
								/>
							</div>
						}
					>
						{title}
					</Tooltip>
				);
			},
			[
				project.config.conditions,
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
							title={label ?? "Product line"}
							variant="secondary"
						/>
					)}
					<div className="grid grid-cols-2 items-stretch gap-4">
						<div className="grid content-start gap-3">
							<div className="grid min-w-0 items-start gap-3">
								<group.AppField name="title">
									{(field) => (
										<StudioTextControl
											label="Line title"
											name={field.name}
											value={field.state.value}
											error={readStudioFieldErrorFn(field.state.meta.errors)}
											onBlurFn={field.handleBlur}
											onChangeFn={field.handleChange}
										/>
									)}
								</group.AppField>
							</div>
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
										onChangeFn={(value) =>
											field.handleChange(value || undefined)
										}
									/>
								)}
							</group.AppField>
							<group.AppField name="runtimeMs">
								{(field) => (
									<field.SecondsField
										step={5}
										label="Production time (seconds)"
										description={
											<Markdown>
												{
													"The base time for one job, before its active Influences apply. The final time is captured when the job starts. A duration of zero finishes on the next game update."
												}
											</Markdown>
										}
									/>
								)}
							</group.AppField>
							<div className="flex min-w-0 items-end justify-between gap-3">
								<group.AppField name="ui">
									{(field) => (
										<field.ChoiceField
											label="Line interface"
											description={
												<Markdown>
													{
														"**Default** shows the inputs. **Simple** hides them while keeping the line and its work controls visible.\n\nInputs are still required and consumed normally. This setting applies in both full and single-line Item Detail."
													}
												</Markdown>
											}
											options={[
												{
													label: "Default",
													value: "default",
												},
												{
													label: "Simple",
													value: "simple",
												},
											]}
										/>
									)}
								</group.AppField>
								<group.Subscribe
									selector={(state) => ({
										trigger: state.values.trigger,
										default: state.values.default,
									})}
								>
									{(markers) =>
										markers.trigger !==
										LineTriggerEnumSchema.enum.manual ? null : (
											<StudioValueField
												as="div"
												label="Line behavior"
											>
												<StudioBooleanToggleGroup
													options={[
														{
															description:
																"The main recipe when this Item is opened. Only one recipe can be Default. Interval jobs are chosen separately.",
															icon: (
																<Star className="size-4 shrink-0" />
															),
															label: "Default",
															onChangeFn: onMarkerChangeFn,
															selected: markers.default,
															value: "default",
														},
													]}
												/>
											</StudioValueField>
										)
									}
								</group.Subscribe>
								<group.Subscribe
									selector={(state) =>
										state.values.trigger !== LineTriggerEnumSchema.enum.manual
									}
								>
									{(weighted) =>
										weighted ? (
											<div className="w-32 shrink-0">
												<group.AppField name="weight">
													{(field) => (
														<field.NumberField
															label="Weight"
															description={
																<Markdown>
																	{
																		"How likely this job is to be chosen compared with the other available jobs for the same timer or Item ending. A Weight of 3 makes it three times as likely as a job with Weight 1.\n\nEnable and Disable Conditions decide which jobs are available first. If none are available, nothing starts. If the chosen job cannot enter the queue, another job is not chosen in its place."
																	}
																</Markdown>
															}
															min={1}
															max={999}
														/>
													)}
												</group.AppField>
											</div>
										) : null
									}
								</group.Subscribe>
							</div>
						</div>
						<group.AppField name="description">
							{(field) => (
								<field.TextAreaField
									fill
									label="Line description"
									optional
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
									"Choose a named Condition for each role. **Disable** wins over Enable; **Hide** wins over Show. Use an always-true Condition for Enable and Show, and an always-false Condition for Disable and Hide, for a line without extra requirements."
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
									<StudioSearchCombobox
										label={conditionFields[name].label}
										description={conditionFields[name].description}
										clearLabel="Clear"
										value={field.state.value}
										options={conditionOptions}
										displaySelectedLabel
										required
										emptyLabel="No Conditions found."
										placeholder="Choose a Condition…"
										renderPreviewFn={() => null}
										renderOptionContentFn={renderConditionOptionFn}
										error={readStudioFieldErrorFn(field.state.meta.errors)}
										onBlurFn={field.handleBlur}
										onChangeFn={field.handleChange}
									/>
								)}
							</group.AppField>
						))}
					</div>
				</StudioFormCard>
				<StudioFormCard>
					<StudioFormSectionDivider
						title="Influences"
						description={
							<Markdown>{`Add a slot with **+**, then choose a shared Influence in its selector. You can change that selection in the same slot. Each Influence appears only once on this Line. The bin removes the slot, keeping the shared definition.

An Influence changes the production time only when its Condition passes. For example, the same **Pollution** Influence can slow several crop recipes near smoke.

Multipliers combine first, then fixed time adjustments are added. The result cannot be negative and is captured when a job starts; later changes do not change that job's duration. With no Influences, the Line uses its base production time.

Create and edit shared definitions in **Logic → Influences**.`}</Markdown>
						}
					/>
					<group.AppField name="influences">
						{(field) => (
							<LineInfluencesControl
								value={field.state.value}
								error={readStudioFieldErrorFn(field.state.meta.errors)}
								onChangeFn={field.handleChange}
							/>
						)}
					</group.AppField>
				</StudioFormCard>
				<StudioRootCard
					className="min-w-0 gap-[var(--ak-viewport-gap)]"
					dataUi="StudioFormCard"
				>
					<div>
						<StudioFormSectionDivider title="Production" />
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
												outcome set for the usual result, or add several
												sets for alternatives. Weights choose an available
												set; its rolls then decide which results happen.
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
		);
	},
});
