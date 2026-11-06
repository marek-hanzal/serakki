import { GitBranch } from "lucide-react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import { readSelfCounterChoicesFn } from "~/counter/fn/readSelfCounterChoicesFn";
import { readItemConditionSubjectsFn } from "~/item-definition/fn/readItemConditionSubjectsFn";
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
	const { config } = useStudioProject();
	const condition = item.conditions.find(({ uid }) => uid === selectedUid);
	const selfCounters =
		condition !== undefined &&
		readConditionNodesFn(condition.root).some(({ node }) => node.type === "counter")
			? readSelfCounterChoicesFn(
					readItemConditionSubjectsFn({
						item,
						items: [
							...config.itemById.values(),
						],
						conditionUid: condition.uid,
					}),
				).counters
			: undefined;
	return condition === undefined ? (
		<Status
			icon={GitBranch}
			variant="flat"
			title="Open a Condition where it is used"
		/>
	) : (
		<RuleSummary
			condition={condition}
			selfCounters={selfCounters}
			wrap
		/>
	);
};
