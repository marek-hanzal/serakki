import { Markdown } from "~/ui/ui/Markdown";
import { Clock, Hourglass } from "lucide-react";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { LineReferencesControl } from "~/production-authoring/ui/LineReferencesControl";
import { StudioCapabilityStatus } from "~/studio-control/ui/StudioCapabilityStatus";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";

/** A timer owns only its duration and references to the Item's local Lines. */
export const TimerSection = ({ kind }: { readonly kind: "lifetime" | "interval" }) => {
	const { form, enableLifetimeFn, enableIntervalFn, lineUid } = useFormSession();
	const lifetime = kind === "lifetime";
	const title = lifetime ? "Lifetime" : "Interval";
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui={lifetime ? "StudioLifetimeSection" : "StudioIntervalSection"}
		>
			<form.Subscribe selector={({ values }) => values[kind]}>
				{(timer) =>
					timer === undefined ? (
						<StudioCapabilityStatus
							icon={lifetime ? Hourglass : Clock}
							title={lifetime ? "No Lifetime configured" : "No Interval configured"}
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
								<StudioFormSectionDivider title={title} />
								{lifetime ? (
									<form.AppField name="lifetime.durationMs">
										{(field) => (
											<field.SecondsField
												label="Duration (seconds)"
												min={0.1}
												step={0.1}
												description={
													<Markdown>
														Time until one available Line is attempted
														once. The countdown continues in storage.
														Reaching zero does not remove the Item; its
														Outcome decides what happens.
													</Markdown>
												}
											/>
										)}
									</form.AppField>
								) : (
									<form.AppField name="interval.intervalMs">
										{(field) => (
											<field.SecondsField
												label="Duration (seconds)"
												min={0.1}
												step={0.1}
												description={
													<Markdown>
														Time between automatic attempts. Time away
														from the Board does not build up missed
														attempts.
													</Markdown>
												}
											/>
										)}
									</form.AppField>
								)}
							</StudioFormCard>
							<form.Subscribe selector={({ values }) => values.lines ?? []}>
								{(lines) => (
									<form.AppField name={`${kind}.lines`}>
										{(field) => (
											<LineReferencesControl
												initialLineUid={lineUid}
												value={field.state.value ?? []}
												lines={lines}
												error={readStudioFieldErrorFn(
													field.state.meta.errors,
												)}
												onChangeFn={field.handleChange}
											/>
										)}
									</form.AppField>
								)}
							</form.Subscribe>
						</>
					)
				}
			</form.Subscribe>
		</div>
	);
};
