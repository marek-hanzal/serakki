import { Markdown } from "~/ui/ui/Markdown";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { Star, Eye, Power, Trash2 } from "lucide-react";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";

import { LineTriggerEnumSchema } from "~/production-line/schema/LineTriggerEnumSchema";
import { StudioForm } from "~/authoring-form/ui/StudioForm";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";

import { InputsControl } from "~/production-authoring/ui/InputsControl";
import { OutcomeControl } from "~/production-authoring/ui/OutcomeControl";
import { RulesControl } from "~/production-authoring/ui/RulesControl";
import { StudioBooleanToggleGroup } from "~/studio-control/ui/StudioBooleanToggleGroup";
import { ResourceReferenceControl } from "~/authoring-form/ui/ResourceReferenceControl";
import { StudioIconButton } from "~/studio-control/ui/StudioIconButton";

const defaultLine: ProductionDraft.Line = {
	uid: "",
	title: "",
	ui: "default",
	description: "",
	trigger: "manual",
	default: false,
	weight: 1,
	show: true,
	enable: true,
	runtimeMs: 0,
	input: [],
	rules: [],
};

const defaultLineFieldsProps: {
	readonly label?: string | null;
	readonly onMarkerChangeFn: (value: boolean) => void;
} = {
	onMarkerChangeFn: () => {
		throw new Error("Line marker handler is missing.");
	},
};

/** Edits one line through registered leaf fields while preserving authored rules. */
export const LineFields = StudioForm.withFieldGroup({
	defaultValues: defaultLine,
	props: defaultLineFieldsProps,
	render: ({ group, label, onMarkerChangeFn }) => {
		const { ruleIndex, whenIndex, outcomeIndex } = useFormSession();
		return (
			<div className="grid gap-[var(--ak-viewport-gap)]">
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
							<group.AppField name="runtimeMs">
								{(field) => (
									<field.SecondsField
										step={5}
										label="Production time (seconds)"
										description={
											<Markdown>
												{
													"How long one job normally takes.\n\nTime multipliers apply first, then adjustments. A result of zero finishes on the next game update.\n"
												}
											</Markdown>
										}
									/>
								)}
							</group.AppField>
							<div className="flex min-w-0 items-end justify-between gap-3">
								<group.Subscribe
									selector={(state) => ({
										trigger: state.values.trigger,
										default: state.values.default,
										enable: state.values.enable,
										show: state.values.show,
									})}
								>
									{(markers) => (
										<StudioValueField
											as="div"
											label="Line behavior"
										>
											<StudioBooleanToggleGroup
												options={[
													...(markers.trigger !==
													LineTriggerEnumSchema.enum.manual
														? []
														: [
																{
																	description: (
																		<Markdown>
																			{
																				"The initial line selected for manual production.\n\nOnly one line may hold this role. It is separate from the **Interval** pool.\n"
																			}
																		</Markdown>
																	),
																	icon: (
																		<Star className="size-4 shrink-0" />
																	),
																	label: "Default",
																	onChangeFn: (value: boolean) =>
																		onMarkerChangeFn(value),
																	selected: markers.default,
																	value: "default",
																},
															]),
													{
														description: (
															<Markdown>
																{
																	"Whether players see this line at the start.\n\nShow and Hide rules may change it. Visibility does not decide whether the line may run.\n"
																}
															</Markdown>
														),
														icon: <Eye className="size-4 shrink-0" />,
														label: "Visible",
														onChangeFn: (value) =>
															group.setFieldValue("show", value),
														selected: markers.show,
														value: "visible",
													},
													{
														description: (
															<Markdown>
																{
																	"Whether this line starts enabled.\n\nEnable and Disable rules may change it during play. Visibility is separate.\n"
																}
															</Markdown>
														),
														icon: <Power className="size-4 shrink-0" />,
														label: "Enabled",
														onChangeFn: (value) =>
															group.setFieldValue("enable", value),
														selected: markers.enable,
														value: "enabled",
													},
												]}
											/>
										</StudioValueField>
									)}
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
																		"Relative chance of selecting this line among eligible lines with the same trigger after their rules are evaluated.\n\nUse a whole number from 1 to 999. A weight of 3 is three times as likely as a weight of 1. If no line is eligible, the trigger has no output; a failed queue attempt does not select another line.\n"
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
							<div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
								<group.AppField name="artwork">
									{(field) => (
										<ResourceReferenceControl
											label="Artwork"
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
								<StudioIconButton
									data-action="clear line artwork"
									type="button"
									data-ui="StudioLineArtworkClear"
									title="Clear"
									onClick={() => group.setFieldValue("artwork", undefined)}
								>
									<Trash2 className="size-4" />
								</StudioIconButton>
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
					<group.Subscribe selector={(state) => state.values.rules}>
						{(rules) => (
							<RulesControl
								initialRuleIndex={
									outcomeIndex === undefined ? ruleIndex : undefined
								}
								initialWhenIndex={
									outcomeIndex === undefined ? whenIndex : undefined
								}
								rules={rules}
								description={
									<Markdown>
										{
											"These rules affect only this line.\n\n- **Show/Hide** controls whether players see it; Hide wins.\n- **Enable/Disable** controls whether it may start; every Enable must pass and Disable wins.\n- **Time** rules multiply the duration first, then add or subtract seconds.\n\nOther lines and queued work keep their own settings.\n"
										}
									</Markdown>
								}
								allowedTypes={[
									"show",
									"hide",
									"enable",
									"disable",
									"runtime:adjust",
									"runtime:multiplier",
								]}
								onChangeFn={(next) => group.setFieldValue("rules", next)}
							/>
						)}
					</group.Subscribe>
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
										description={<Markdown>Production outcome help</Markdown>}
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
