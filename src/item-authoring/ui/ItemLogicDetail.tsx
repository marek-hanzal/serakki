import { GitBranch } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { RuleSummary } from "~/rule/ui/RuleSummary";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { Status } from "~/ui/ui/Status";

/** Reads only this Item's saved logic; Edit returns to the shared Item draft. */
export const ItemLogicDetail = ({
	item,
	selectedUid,
}: {
	readonly item: ItemSchema.Type;
	readonly selectedUid?: string;
}) =>
	item.conditions.length === 0 ? (
		<Status
			icon={GitBranch}
			variant="flat"
			size="large"
			title="No Conditions configured"
		/>
	) : (
		<StudioCollectionSelector
			key={`${item.uid}:${selectedUid ?? ""}`}
			dataUi="StudioItemConditionsDetail"
			label="Conditions"
			count={item.conditions.length}
			navigationCard
			initialSelectedIndex={Math.max(
				0,
				item.conditions.findIndex(({ uid }) => uid === selectedUid),
			)}
			itemLabelFn={(index) => item.conditions[index].title}
			itemSearchTermsFn={(index) => [
				item.conditions[index].uid,
			]}
		>
			{(index) => (
				<StudioFormCard>
					<RuleSummary
						ownerItem={item}
						condition={item.conditions[index]}
						wrap
					/>
				</StudioFormCard>
			)}
		</StudioCollectionSelector>
	);
