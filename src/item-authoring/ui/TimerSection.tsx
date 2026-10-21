import { Clock, Hourglass } from "lucide-react";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { RulesControl } from "~/production-authoring/ui/RulesControl";
import { ProductionLinesSection } from "~/item-authoring/ui/ProductionLinesSection";
import { StudioCapabilityStatus } from "~/studio-control/ui/StudioCapabilityStatus";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { SectionEnd } from "~/ui/ui/SectionEnd";
import { StudioFormSection } from "~/studio-control/ui/StudioFormSection";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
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
			data-ui={lifetime ? "StudioLifetimeSection" : "StudioIntervalSection"}
		>
			<form.Subscribe selector={(state) => state.values[kind]}>
				{(timer) =>
					timer === undefined ? (
						<StudioCapabilityStatus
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
							<StudioFormCard>
								<StudioFormSectionDivider title={translator.textFn(title)} />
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
												<StudioChoiceControl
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
							</StudioFormCard>
							{lifetime ? (
								<StudioFormSection
									title={translator.textFn("Rules")}
									description={rulesDescription}
								>
									<StudioFormCard>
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
														form.setFieldValue("lifetime.rules", next)
													}
												/>
											)}
										</form.Subscribe>
									</StudioFormCard>
								</StudioFormSection>
							) : null}
							<ProductionLinesSection kind={kind} />
						</div>
					)
				}
			</form.Subscribe>
		</div>
	);
};
