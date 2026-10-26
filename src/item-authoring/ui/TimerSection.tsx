import { Markdown } from "~/ui/ui/Markdown";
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

/** Shared timer timing, with Lifetime-only status and rules. */
export const TimerSection = ({ kind }: { readonly kind: "lifetime" | "interval" }) => {
	const { form, enableLifetimeFn, enableIntervalFn, ruleIndex, whenIndex, outcomeIndex } =
		useFormSession();

	const lifetime = kind === "lifetime";
	const title = lifetime ? "Lifetime" : "Interval";
	const rulesDescription = (
		<Markdown>
			Enable and Disable rules control this countdown without changing Interval.
		</Markdown>
	);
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
							title={lifetime ? "No Lifetime configured" : "No Interval configured"}
							summary={
								lifetime
									? "Give this item a finite Lifetime."
									: "Add a recurring Interval to this item."
							}
							size="large"
							actionLabel="Enable"
							onEnableFn={lifetime ? enableLifetimeFn : enableIntervalFn}
						/>
					) : (
						<div className="grid gap-[var(--ak-viewport-gap)]">
							<StudioFormCard>
								<StudioFormSectionDivider title={title} />
								<div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4">
									{lifetime ? (
										<form.AppField name="lifetime.durationMs">
											{(field) => (
												<field.SecondsField
													label="Lifetime (seconds)"
													description={
														<Markdown>
															Time until the item ends while this
															timer is enabled. Its countdown
															continues in storage.
														</Markdown>
													}
													min={5}
													step={5}
												/>
											)}
										</form.AppField>
									) : (
										<form.AppField name="interval.intervalMs">
											{(field) => (
												<field.SecondsField
													label="Interval (seconds)"
													description={
														<Markdown>
															Time between pulses. A pulse outside the
															Board cannot start production or build
															up missed work.
														</Markdown>
													}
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
														<Markdown>
															Initial Lifetime status. Its own rules
															can enable or disable it during play.
														</Markdown>
													}
													label="Status"
													options={[
														{
															label: "Enabled",
															value: "enabled",
														},
														{
															label: "Disabled",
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
									title="Rules"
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
