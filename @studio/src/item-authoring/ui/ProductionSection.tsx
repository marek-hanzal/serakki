import { Factory } from "lucide-react";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { ProductionBindingsControl } from "~studio/item-authoring/ui/ProductionBindingsControl";
import { StudioCapabilityTransition } from "~studio/studio-control/ui/StudioCapabilityTransition";
import { DisabledCapabilityStatus } from "~studio/studio-control/ui/DisabledCapabilityStatus";

/** Production owns its recipes and work settings. */
export const ProductionSection = () => {
	const {
		value: { production },
		enableProductionFn,
	} = useFormSession();
	return (
		<StudioCapabilityTransition enabled={production !== undefined}>
			<div
				className="grid gap-[var(--ak-viewport-gap)]"
				data-ui="StudioProductionSection"
			>
				{production === undefined ? (
					<DisabledCapabilityStatus
						data-action="enable production"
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
	);
};
