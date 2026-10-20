import { BatteryMedium } from "lucide-react";
import { EditorCapabilityStatus } from "~/editor-control/ui/EditorCapabilityStatus";
import { EditorFormCard } from "~/editor-control/ui/EditorFormCard";
import { EditorFormSectionDivider } from "~/editor-control/ui/EditorFormSectionDivider";
import { EditorNumberControl } from "~/editor-control/ui/EditorNumberControl";
import { readEditorFieldErrorFn } from "~/editor-control/fn/readEditorFieldErrorFn";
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
			data-ui="EditorUnitsSection"
		>
			<form.Subscribe selector={(state) => state.values.units}>
				{(units) =>
					units === undefined ? (
						<EditorCapabilityStatus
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
							<EditorFormCard>
								<EditorFormSectionDivider title={translator.textFn("Units")} />
								<form.AppField name="units.amount">
									{(field) => (
										<EditorNumberControl
											label={translator.textFn("Units")}
											description={<Mx label="Initial units help" />}
											name={field.name}
											value={field.state.value ?? Number.NaN}
											min={1}
											step={1}
											required
											error={readEditorFieldErrorFn(field.state.meta.errors)}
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
							</EditorFormCard>
							<ProductionLinesSection kind="units" />
						</div>
					)
				}
			</form.Subscribe>
		</div>
	);
};
