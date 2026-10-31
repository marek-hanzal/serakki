import { Markdown } from "~/ui/ui/Markdown";
import { BatteryMedium } from "lucide-react";
import { StudioCapabilityStatus } from "~/studio-control/ui/StudioCapabilityStatus";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { LineReferencesControl } from "~/production-authoring/ui/LineReferencesControl";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { SectionEnd } from "~/ui/ui/SectionEnd";

/** Units owns its supply and depletion lines without another capability status or rule gate. */
export const UnitsSection = () => {
	const { form, lineUid } = useFormSession();

	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="StudioUnitsSection"
		>
			<form.Subscribe selector={(state) => state.values.units}>
				{(units) =>
					units === undefined ? (
						<StudioCapabilityStatus
							icon={BatteryMedium}
							title="No Units configured"
							summary="Give this item a finite supply of Units."
							size="large"
							actionLabel="Enable"
							onEnableFn={() =>
								form.setFieldValue("units", {
									amount: 1,
									lines: [],
								})
							}
						/>
					) : (
						<div className="grid gap-[var(--ak-viewport-gap)]">
							<StudioFormCard>
								<StudioFormSectionDivider title="Units" />
								<form.AppField name="units.amount">
									{(field) => (
										<StudioNumberControl
											label="Units"
											description={
												<Markdown>
													{
														"Units given to each new Item.\n\nUnit costs and **Spend** merges reduce them. Spending the last Unit attempts one available Line from this list once. Reaching zero does not remove the Item; use an explicit **Remove** Outcome if it should disappear."
													}
												</Markdown>
											}
											name={field.name}
											value={field.state.value ?? Number.NaN}
											min={1}
											step={1}
											required
											error={readStudioFieldErrorFn(field.state.meta.errors)}
											onBlurFn={field.handleBlur}
											onChangeFn={field.handleChange}
										/>
									)}
								</form.AppField>
								<SectionEnd />
							</StudioFormCard>
							<form.Subscribe selector={({ values }) => values.lines ?? []}>
								{(lines) => (
									<form.AppField name="units.lines">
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
						</div>
					)
				}
			</form.Subscribe>
		</div>
	);
};
