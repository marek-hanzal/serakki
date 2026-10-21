import { BatteryMedium } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { DetailFact } from "~/item-authoring/ui/DetailFact";
import { DetailFacts } from "~/item-authoring/ui/DetailFacts";
import { DisabledCapabilityDetail } from "~/item-authoring/ui/DisabledCapabilityDetail";
import { ProductionDetail } from "~/item-authoring/ui/ProductionDetail";
import { useTranslator } from "~/translation/ui/useTranslator";
import { Mx } from "~/translation/ui/Mx";

/** Shows the authored unit supply and its own depletion lines. */
export const UnitsDetail = ({ item }: { readonly item: ItemSchema.Type }) => {
	const translator = useTranslator();
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="StudioUnitsDetail"
		>
			{item.units === undefined ? (
				<StudioRootCard dataUi="StudioUnitsDisabledCard">
					<DisabledCapabilityDetail
						capability="units"
						itemUid={item.uid}
						actionLabel={translator.textFn("Enable")}
						icon={BatteryMedium}
						title={translator.textFn("No Units configured")}
						summary={translator.textFn("Item units empty title")}
						size="large"
					/>
				</StudioRootCard>
			) : (
				<>
					<StudioRootCard dataUi="StudioUnitsSupplyCard">
						<DetailFacts>
							<DetailFact
								label={translator.textFn("Units")}
								description={<Mx label="Authored Units amount summary help" />}
								value={item.units.amount}
							/>
						</DetailFacts>
					</StudioRootCard>
					<ProductionDetail
						item={item}
						kind="units"
					/>
				</>
			)}
		</div>
	);
};
