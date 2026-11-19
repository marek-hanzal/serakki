import { Factory } from "lucide-react";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { ProductionBindingsControl } from "~studio/item-authoring/ui/ProductionBindingsControl";
import { StudioCapabilityTransition } from "~studio/studio-control/ui/StudioCapabilityTransition";
import { StudioCapabilityStatus } from "~studio/studio-control/ui/StudioCapabilityStatus";

/** Production owns its recipes and work settings. */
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
								summary="Add Production Lines players can start on this Item."
								size="large"
								actionLabel="Enable"
								onEnableFn={enableProductionFn}
							/>
						) : (
							<ProductionBindingsControl />
						)}
					</div>
				</StudioCapabilityTransition>
			)}
		</form.Subscribe>
	);
};
