import { ProductionLinesSection } from "~/item-authoring/ui/ProductionLinesSection";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSection } from "~/studio-control/ui/StudioFormSection";
import { Mx } from "~/translation/ui/Mx";
import { useTranslator } from "~/translation/ui/useTranslator";

/** Authors manual production capacity and lines; timed lines belong to Lifetime and Interval. */
export const ProductionSection = () => {
	const { form } = useFormSession();
	const translator = useTranslator();
	return (
		<div className="grid gap-[var(--ak-viewport-gap)]">
			<StudioFormSection
				description={<Mx label="Production queue capacity help" />}
				required
				title={translator.textFn("Queue capacity")}
			>
				<StudioFormCard>
					<form.AppField name="maxQueueSize">
						{(field) => (
							<field.NumberField
								label={translator.textFn("Queue capacity")}
								labelVisible={false}
								min={1}
							/>
						)}
					</form.AppField>
				</StudioFormCard>
			</StudioFormSection>
			<ProductionLinesSection kind="manual" />
		</div>
	);
};
