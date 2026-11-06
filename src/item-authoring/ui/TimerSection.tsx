import { Markdown } from "~/ui/ui/Markdown";
import { Clock, Hourglass } from "lucide-react";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { WeightedLinesControl } from "~/production-authoring/ui/WeightedLinesControl";
import { LifetimeActionControl } from "~/production-authoring/ui/LifetimeActionControl";
import { StudioCapabilityTransition } from "~/studio-control/ui/StudioCapabilityTransition";
import { StudioCapabilityStatus } from "~/studio-control/ui/StudioCapabilityStatus";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";

/** A timer owns its duration and its authored action. */
export const TimerSection = ({ kind }: { readonly kind: "lifetime" | "interval" }) => {
	const { form, enableLifetimeFn, enableIntervalFn } = useFormSession();
	const lifetime = kind === "lifetime";
	return (
		<form.Subscribe selector={({ values }) => values[kind]}>
			{(timer) => (
				<StudioCapabilityTransition enabled={timer !== undefined}>
					<div
						className="grid gap-[var(--ak-viewport-gap)]"
						data-ui={lifetime ? "StudioLifetimeSection" : "StudioIntervalSection"}
					>
						{timer === undefined ? (
							<StudioCapabilityStatus
								icon={lifetime ? Hourglass : Clock}
								title={
									lifetime ? "No Lifetime configured" : "No Interval configured"
								}
								summary={
									lifetime
										? "Give this Item a finite Lifetime."
										: "Add a recurring Interval to this Item."
								}
								size="large"
								actionLabel="Enable"
								onEnableFn={lifetime ? enableLifetimeFn : enableIntervalFn}
							/>
						) : (
							<>
								<StudioFormCard>
									{lifetime ? (
										<form.AppField name="lifetime.durationMs">
											{(field) => (
												<field.DurationField
													label="Duration (mm:ss)"
													min={100}
													step={100}
													description={
														<Markdown>
															Time until the configured action is
															attempted once. The countdown continues
															in storage. Add a Remove Outcome if the
															Item should disappear at expiry.
														</Markdown>
													}
												/>
											)}
										</form.AppField>
									) : (
										<form.AppField name="interval.intervalMs">
											{(field) => (
												<field.DurationField
													label="Duration (mm:ss)"
													min={100}
													step={100}
													description={
														<Markdown>
															Time between automatic attempts. Time
															away from the Board does not build up
															missed attempts.
														</Markdown>
													}
												/>
											)}
										</form.AppField>
									)}
								</StudioFormCard>
								{lifetime ? (
									<form.AppField name="lifetime">
										{(field) =>
											field.state.value === undefined ? null : (
												<LifetimeActionControl
													value={field.state.value}
													onChangeFn={field.handleChange}
												/>
											)
										}
									</form.AppField>
								) : (
									<form.AppField name="interval.lines">
										{(field) => (
											<WeightedLinesControl
												value={field.state.value ?? []}
												error={readStudioFieldErrorFn(
													field.state.meta.errors,
												)}
												onChangeFn={field.handleChange}
											/>
										)}
									</form.AppField>
								)}
							</>
						)}
					</div>
				</StudioCapabilityTransition>
			)}
		</form.Subscribe>
	);
};
