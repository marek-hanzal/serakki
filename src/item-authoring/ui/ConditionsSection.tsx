import { useStore } from "@tanstack/react-form";
import { useState } from "react";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import { useFormSession } from "~/item-authoring/ui/useFormSession";

/** UID-targeted repair links remain available without exposing a global Condition catalogue. */
const ConditionTarget = ({ uid }: { readonly uid: string }) => {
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
	const { form, conditionUid } = useFormSession();
	const conditions = useStore(form.store, (state) => state.values.conditions);
	const uid = conditionUid ?? conditions[0]?.uid ?? "";
	return (
		<ConditionTarget
			key={uid}
			uid={uid}
		/>
	);
};
