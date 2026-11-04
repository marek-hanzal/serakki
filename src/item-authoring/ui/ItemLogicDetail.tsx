import { GitBranch } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { RuleSummary } from "~/rule/ui/RuleSummary";
import { Status } from "~/ui/ui/Status";

/** References inspect one saved definition; the registry has no catalogue page. */
export const ItemLogicDetail = ({
	item,
	selectedUid,
}: {
	readonly item: ItemSchema.Type;
	readonly selectedUid?: string;
}) => {
	const condition = item.conditions.find(({ uid }) => uid === selectedUid);
	return condition === undefined ? (
		<Status
			icon={GitBranch}
			variant="flat"
			title="Open a Condition where it is used"
		/>
	) : (
		<RuleSummary
			ownerItem={item}
			condition={condition}
			wrap
		/>
	);
};
