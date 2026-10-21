import { BatteryMedium } from "lucide-react";
import { StudioCapabilityStatus } from "~/studio-control/ui/StudioCapabilityStatus";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { ProductionLinesSection } from "~/item-authoring/ui/ProductionLinesSection";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { SectionEnd } from "~/ui/ui/SectionEnd";
import { useTranslator } from "~/translation/ui/useTranslator";
import { Mx } from "~/translation/ui/Mx";

/** Units owns its supply and depletion lines without another capability status or rule gate. */
export const UnitsSection = () => {
	const { form } = useFormSession();
	const translator = useTranslator();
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
							title={translator.textFn("No Units configured")}
							summary={translator.textFn("Item units empty title")}
							size="large"
							actionLabel={translator.textFn("Enable")}
							onEnableFn={() =>
								form.setFieldValue("units", {
									amount: 1,
								})
							}
						/>
					) : (
						<div className="grid gap-[var(--ak-viewport-gap)]">
							<StudioFormCard>
								<StudioFormSectionDivider title={translator.textFn("Units")} />
								<form.AppField name="units.amount">
									{(field) => (
										<StudioNumberControl
											label={translator.textFn("Units")}
											description={<Mx label="Initial units help" />}
											name={field.name}
											value={field.state.value ?? Number.NaN}
											min={1}
											step={1}
											required
											error={readStudioFieldErrorFn(field.state.meta.errors)}
											onBlurFn={field.handleBlur}
											onChangeFn={(amount) =>
												form.setFieldValue("units", {
													amount,
												})
											}
										/>
									)}
								</form.AppField>
								<SectionEnd />
							</StudioFormCard>
							<ProductionLinesSection kind="units" />
						</div>
					)
				}
			</form.Subscribe>
		</div>
	);
};
