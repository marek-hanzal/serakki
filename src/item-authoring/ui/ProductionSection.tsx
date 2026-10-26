import { Markdown } from "~/ui/ui/Markdown";
import { ProductionLinesSection } from "~/item-authoring/ui/ProductionLinesSection";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSection } from "~/studio-control/ui/StudioFormSection";

/** Authors manual production capacity and lines; timed lines belong to Lifetime and Interval. */
export const ProductionSection = () => {
	const { form } = useFormSession();

	return (
		<div className="grid gap-[var(--ak-viewport-gap)]">
			<StudioFormSection
				description={
					<Markdown>
						{
							"Maximum work accepted across all lines on this item.\n\nThe active job counts, so capacity **3** means one active job plus at most two waiting.\n"
						}
					</Markdown>
				}
				required
				title="Queue capacity"
			>
				<StudioFormCard>
					<form.AppField name="maxQueueSize">
						{(field) => (
							<field.NumberField
								label="Queue capacity"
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
