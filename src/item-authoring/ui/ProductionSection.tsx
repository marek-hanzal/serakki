import { Factory } from "lucide-react";
import { Markdown } from "~/ui/ui/Markdown";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { ProductionBindingsControl } from "~/item-authoring/ui/ProductionBindingsControl";
import { StudioCapabilityTransition } from "~/studio-control/ui/StudioCapabilityTransition";
import { StudioCapabilityStatus } from "~/studio-control/ui/StudioCapabilityStatus";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";

/** Production owns its recipes, work settings and queue capacity. */
export const ProductionSection = () => {
	const { form, enableProductionFn } = useFormSession();
	return (
		<form.Subscribe selector={({ values }) => values.production}>
			{(production) => (
				<StudioCapabilityTransition enabled={production !== undefined}>
					<div
						className="grid gap-[var(--ak-viewport-gap)]"
						data-ui="StudioProductionSection"
					>
						{production === undefined ? (
							<StudioCapabilityStatus
								icon={Factory}
								title="No Production configured"
								summary="Enable a shared queue and add Production Lines players can run on this Item."
								size="large"
								actionLabel="Enable"
								onEnableFn={enableProductionFn}
							/>
						) : (
							<>
								<StudioFormCard>
									<StudioFormSectionDivider title="Queue" />
									<form.AppField name="production.maxQueueSize">
										{(field) => (
											<field.NumberField
												label="Queue capacity"
												min={1}
												description={
													<Markdown>
														{
															"Maximum work accepted by this Item, including the active job. Capacity **3** allows one active job and two waiting."
														}
													</Markdown>
												}
											/>
										)}
									</form.AppField>
								</StudioFormCard>
								<ProductionBindingsControl />
							</>
						)}
					</div>
				</StudioCapabilityTransition>
			)}
		</form.Subscribe>
	);
};
