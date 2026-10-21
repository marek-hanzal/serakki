import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { Star, Eye, Power, Trash2 } from "lucide-react";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { useTranslator } from "~/translation/ui/useTranslator";
import { LineTriggerEnumSchema } from "~/production-line/schema/LineTriggerEnumSchema";
import { StudioForm } from "~/authoring-form/ui/StudioForm";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { Mx } from "~/translation/ui/Mx";
import { InputsControl } from "~/production-authoring/ui/InputsControl";
import { OutcomeControl } from "~/production-authoring/ui/OutcomeControl";
import { RulesControl } from "~/production-authoring/ui/RulesControl";
import { StudioBooleanToggleGroup } from "~/studio-control/ui/StudioBooleanToggleGroup";
import { ResourceReferenceControl } from "~/authoring-form/ui/ResourceReferenceControl";
import { StudioIconButton } from "~/studio-control/ui/StudioIconButton";

const defaultLine: ProductionDraft.Line = {
	uid: "",
	title: "",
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
		const translator = useTranslator();
		const { ruleIndex, whenIndex, outcomeIndex } = useFormSession();
		return (
			<div className="grid gap-[var(--ak-viewport-gap)]">
				<StudioFormCard>
					{label === null ? null : (
						<StudioFormSectionDivider
							title={label ?? translator.textFn("Product line")}
							variant="secondary"
						/>
					)}
					<div className="grid grid-cols-2 items-stretch gap-4">
						<div className="grid content-start gap-3">
							<div className="grid min-w-0 items-start gap-3">
								<group.AppField name="title">
									{(field) => (
										<StudioTextControl
											label={translator.textFn("Line title")}
											name={field.name}
											value={field.state.value}
											error={readStudioFieldErrorFn(field.state.meta.errors)}
											onBlurFn={field.handleBlur}
											onChangeFn={field.handleChange}
										/>
									)}
								</group.AppField>
							</div>
							<group.AppField name="runtimeMs">
								{(field) => (
									<field.SecondsField
										step={5}
										label={translator.textFn("Runtime (seconds)")}
										description={<Mx label="Production line runtime help" />}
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
											label={translator.textFn("Line behavior")}
										>
											<StudioBooleanToggleGroup
												options={[
													...(markers.trigger !==
													LineTriggerEnumSchema.enum.manual
														? []
														: [
																{
																	description: (
																		<Mx label="Production line default help" />
																	),
																	icon: (
																		<Star className="size-4 shrink-0" />
																	),
																	label: translator.textFn(
																		"Default",
																	),
																	onChangeFn: (value: boolean) =>
																		onMarkerChangeFn(value),
																	selected: markers.default,
																	value: "default",
																},
															]),
													{
														description: (
															<Mx label="Production line visibility help" />
														),
														icon: <Eye className="size-4 shrink-0" />,
														label: translator.textFn("Visible"),
														onChangeFn: (value) =>
															group.setFieldValue("show", value),
														selected: markers.show,
														value: "visible",
													},
													{
														description: (
															<Mx label="Production line enabled help" />
														),
														icon: <Power className="size-4 shrink-0" />,
														label: translator.textFn("Enabled"),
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
															label={translator.textFn("Weight")}
															description={<Mx label="Weight help" />}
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
											label={translator.textFn("Artwork")}
											emptyLabel={translator.textFn(
												"No artwork matches this search.",
											)}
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
									title={translator.textFn("Clear")}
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
									label={translator.textFn("Line description")}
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
								description={<Mx label="Production line rules help" />}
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
						<StudioFormSectionDivider title={translator.textFn("Production")} />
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
										description={<Mx label="Production outcome help" />}
										title={translator.textFn("Outcomes")}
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
