import { Clock, Hourglass } from "lucide-react";
import { EditorChoiceControl } from "~/editor-control/ui/EditorValueControls";
import { useFormSession } from "~/item-authoring/ui/FormContext";
import type { RuleSchema } from "~/production-action/schema/RuleSchema";
import { RulesControl } from "~/production-authoring/ui/RulesControl";
import { ProductionLinesSection } from "~/item-authoring/ui/ProductionLinesSection";
import { EditorCapabilityStatus } from "~/editor-control/ui/EditorCapabilityStatus";
import { EditorFormCard } from "~/editor-control/ui/EditorFormCard";
import { SectionEnd } from "~/ui/ui/SectionEnd";
import { EditorFormSection } from "~/editor-control/ui/EditorFormSection";
import { EditorFormSectionDivider } from "~/editor-control/ui/EditorFormSectionDivider";
import { useTranslator } from "~/translation/ui/useTranslator";
import { Mx } from "~/translation/ui/Mx";

/** Shared timer timing, with Lifetime-only status and rules. */
export const TimerSection = ({ kind }: { readonly kind: "lifetime" | "interval" }) => {
	const { form, enableLifetimeFn, enableIntervalFn, ruleIndex, whenIndex, outcomeIndex } =
		useFormSession();
	const translator = useTranslator();
	const lifetime = kind === "lifetime";
	const title = lifetime ? "Lifetime" : "Interval";
	const rulesDescription = <Mx label="Lifetime rules help" />;
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui={lifetime ? "EditorLifetimeSection" : "EditorIntervalSection"}
		>
			<form.Subscribe selector={(state) => state.values[kind]}>
				{(timer) =>
					timer === undefined ? (
						<EditorCapabilityStatus
							icon={lifetime ? Hourglass : Clock}
							title={translator.textFn(
								lifetime ? "No Lifetime configured" : "No Interval configured",
							)}
							summary={translator.textFn(
								lifetime
									? "Item lifetime empty title"
									: "Item interval empty title",
							)}
							size="large"
							actionLabel={translator.textFn("Enable")}
							onEnableFn={lifetime ? enableLifetimeFn : enableIntervalFn}
						/>
					) : (
						<div className="grid gap-[var(--ak-viewport-gap)]">
							<EditorFormCard>
								<EditorFormSectionDivider title={translator.textFn(title)} />
								<div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4">
									{lifetime ? (
										<form.AppField name="lifetime.durationMs">
											{(field) => (
												<field.SecondsField
													label={translator.textFn("Lifetime (seconds)")}
													description={<Mx label="Lifetime timer help" />}
													min={5}
													step={5}
												/>
											)}
										</form.AppField>
									) : (
										<form.AppField name="interval.intervalMs">
											{(field) => (
												<field.SecondsField
													label={translator.textFn("Interval (seconds)")}
													description={<Mx label="Interval timer help" />}
													min={5}
													step={5}
												/>
											)}
										</form.AppField>
									)}
									{lifetime ? (
										<form.AppField name="lifetime.enable">
											{(field) => (
												<EditorChoiceControl
													description={
														<Mx label="Lifetime status help" />
													}
													label={translator.textFn("Status")}
													options={[
														{
															label: translator.textFn("Enabled"),
															value: "enabled",
														},
														{
															label: translator.textFn("Disabled"),
															value: "disabled",
														},
													]}
													required={false}
													value={
														field.state.value ? "enabled" : "disabled"
													}
													onChangeFn={(value) =>
														field.handleChange(value === "enabled")
													}
												/>
											)}
										</form.AppField>
									) : null}
								</div>
								<SectionEnd />
							</EditorFormCard>
							{lifetime ? (
								<EditorFormSection
									title={translator.textFn("Rules")}
									description={rulesDescription}
								>
									<EditorFormCard>
										<form.Subscribe
											selector={(state) => state.values.lifetime?.rules ?? []}
										>
											{(rules) => (
												<RulesControl
													initialRuleIndex={
														outcomeIndex === undefined
															? ruleIndex
															: undefined
													}
													initialWhenIndex={
														outcomeIndex === undefined
															? whenIndex
															: undefined
													}
													headerVisible={false}
													rules={rules}
													allowedTypes={[
														"enable",
														"disable",
													]}
													description={rulesDescription}
													onChangeFn={(next) =>
														form.setFieldValue(
															"lifetime.rules",
															next as RuleSchema.Type[],
														)
													}
												/>
											)}
										</form.Subscribe>
									</EditorFormCard>
								</EditorFormSection>
							) : null}
							<ProductionLinesSection kind={kind} />
						</div>
					)
				}
			</form.Subscribe>
		</div>
	);
};
