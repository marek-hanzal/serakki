import { GitBranch } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { RuleSummary } from "~studio/rule/ui/RuleSummary";
import { Status } from "~/primitive/ui/Status";

/** References inspect one saved definition; the registry has no catalogue page. */
export const ItemLogicDetail = ({
	item,
	selectedUid,
}: {
	readonly item: ItemSchema.Type;
	readonly selectedUid?: number;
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
			condition={condition}
			wrap
		/>
	);
};
