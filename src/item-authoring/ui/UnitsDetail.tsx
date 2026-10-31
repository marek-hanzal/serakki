import { Markdown } from "~/ui/ui/Markdown";
import { BatteryMedium } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { DetailFact } from "~/item-authoring/ui/DetailFact";
import { DetailFacts } from "~/item-authoring/ui/DetailFacts";
import { DisabledCapabilityDetail } from "~/item-authoring/ui/DisabledCapabilityDetail";
import { LineReferencesDetail } from "~/item-authoring/ui/LineReferencesDetail";

/** Shows the authored unit supply and its own depletion lines. */
export const UnitsDetail = ({ item }: { readonly item: ItemSchema.Type }) => {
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
						actionLabel="Enable"
						icon={BatteryMedium}
						title="No Units configured"
						summary="Give this item a finite supply of Units."
						size="large"
					/>
				</StudioRootCard>
			) : (
				<>
					<StudioRootCard dataUi="StudioUnitsSupplyCard">
						<DetailFacts>
							<DetailFact
								label="Units"
								description={
									<Markdown>
										{
											"Units stored inside each new item.\n\nEach item keeps its own supply.\n"
										}
									</Markdown>
								}
								value={item.units.amount}
							/>
						</DetailFacts>
					</StudioRootCard>
					<LineReferencesDetail
						item={item}
						value={item.units?.lines ?? []}
					/>
				</>
			)}
		</div>
	);
};
