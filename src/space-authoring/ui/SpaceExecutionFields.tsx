import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { useState } from "react";
import { match } from "ts-pattern";
import type { SpaceSection } from "~/space-authoring/type/SpaceSection";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";

/** Space shares Condition controls with Item authoring. */
export const SpaceExecutionFields = ({
	value,
	section,
}: {
	readonly value: SpaceSchema.Type;
	readonly section: SpaceSection;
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
		.otherwise(() => null);
};
