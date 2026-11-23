import { useStore } from "@tanstack/react-form";
import { useState } from "react";
import { ConditionControl } from "~studio/condition/ui/ConditionControl";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";

/** UID-targeted repair links remain available without exposing a global Condition catalogue. */
const ConditionTarget = ({ uid }: { readonly uid: number }) => {
	const [selectedUid, setSelectedUidFn] = useState(uid);
	return (
		<ConditionControl
			label="Condition"
			value={selectedUid}
			initialOpen
			onChangeFn={setSelectedUidFn}
		/>
	);
};

export const ConditionsSection = () => {
	const {
		form,
		selection: { conditionUid },
	} = useFormSession();
	const conditions = useStore(form.store, (state) => state.values.conditions);
	const uid = conditionUid ?? conditions[0]?.uid ?? 0;
	return (
		<ConditionTarget
			key={uid}
			uid={uid}
		/>
	);
};
