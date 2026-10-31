import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { StudioItemReferenceControl } from "~/authoring-form/ui/StudioItemReferenceControl";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ReactNode } from "react";

interface SelectorControlProps {
	readonly clearLabel?: string;
	readonly description?: ReactNode;
	readonly emptyLabel?: string;
	readonly error?: string;
	readonly includeItemFn?: (item: ItemSchema.Type) => boolean;
	readonly label?: string;
	readonly labelVisible?: boolean;
	readonly onChangeFn: (selector: SelectorSchema.Type) => void;
	readonly value: SelectorSchema.Type;
}

/** Edits one explicit canonical item selector. */
export const SelectorControl = ({
	clearLabel,
	description,
	emptyLabel,
	error,
	includeItemFn,
	label,
	labelVisible = true,
	onChangeFn,
	value,
}: SelectorControlProps) => {
	return (
		<StudioItemReferenceControl
			clearLabel={clearLabel}
			description={description}
			emptyLabel={emptyLabel}
			error={error}
			includeItemFn={includeItemFn}
			label={label ?? "Selected item"}
			labelVisible={labelVisible}
			value={value.itemUid}
			onChangeFn={(itemUid) =>
				onChangeFn({
					...value,
					itemUid,
				})
			}
		/>
	);
};
