import { useState } from "react";
import { match } from "ts-pattern";
import type { SpaceDraft } from "~/space-authoring/type/SpaceDraft";
import type { SpaceSection } from "~/space-authoring/type/SpaceSection";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import { ReactionCollectionControl } from "~/reaction/ui/ReactionCollectionControl";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";

/** Space shares Condition and Reaction controls with Item authoring. */
export const SpaceExecutionFields = ({
	value,
	section,
	onChangeFn,
}: {
	readonly value: SpaceDraft;
	readonly section: SpaceSection;
	readonly onChangeFn: (value: SpaceDraft) => void;
}) => {
	const { selection } = useLineAuthoring();
	const [selectedConditionUid, setSelectedConditionUidFn] = useState(
		selection.conditionUid ?? value.conditions[0]?.uid ?? "",
	);
	return match(section)
		.with("conditions", () => (
			<ConditionControl
				label="Condition"
				value={selectedConditionUid}
				initialOpen
				onChangeFn={setSelectedConditionUidFn}
			/>
		))
		.with("reactions", () => (
			<ReactionCollectionControl
				value={value.reactions}
				onChangeFn={(reactions) =>
					onChangeFn({
						...value,
						reactions: reactions.length === 0 ? undefined : reactions,
					})
				}
			/>
		))
		.otherwise(() => null);
};
