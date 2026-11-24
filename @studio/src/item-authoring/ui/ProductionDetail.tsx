import { Factory } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { DisabledCapabilityDetail } from "~studio/item-authoring/ui/DisabledCapabilityDetail";
import { ProductionLineDetail } from "~studio/item-authoring/ui/ProductionLineDetail";
import { useRevealEntry } from "~studio/authoring-shell/ui/useRevealEntry";

/** Lists every Production-owned recipe in authored order; each card links to its Edit route. */
export const ProductionDetail = ({ item }: { readonly item: ItemSchema.Type }) => {
	const { containerRef, revealedUid } = useRevealEntry();
	const production = item.production;
	if (production === undefined)
		return (
			<StudioRootCard dataUi="StudioProductionDisabledCard">
				<DisabledCapabilityDetail
					capability="production"
					itemUid={item.uid}
					title="No Production configured"
					actionLabel="Enable"
					icon={Factory}
					size="large"
				/>
			</StudioRootCard>
		);
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="StudioItemProductionDetail"
			ref={containerRef}
		>
			{production.lines.map((line) => (
				<ProductionLineDetail
					key={line.uid}
					item={item}
					line={line}
					revealed={line.uid === revealedUid}
				/>
			))}
		</div>
	);
};
