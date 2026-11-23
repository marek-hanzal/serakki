import type { z } from "zod";
import type { ReplaceOutcomeSchema } from "~/outcome/schema/ReplaceOutcomeSchema";
import { StudioItemReferenceControl } from "~studio/authoring-form/ui/StudioItemReferenceControl";
import { useFormValidation } from "~studio/item-authoring/ui/useFormValidation";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";

export const ReplaceOutcomeFields = ({
	path,
	onChangeFn,
	value,
}: {
	readonly path: ReadonlyArray<PropertyKey>;
	readonly value: z.infer<typeof ReplaceOutcomeSchema>;
	readonly onChangeFn: (value: z.infer<typeof ReplaceOutcomeSchema>) => void;
}) => {
	const { issues: validationIssues } = useFormValidation(path);
	return (
		<StudioItemReferenceControl
			label="Item"
			description="Remove Self and create a fresh Item in this exact cell. Work and Inventory rooms use ordinary removal cleanup. Later Self operations keep the retired original ID and do nothing."
			error={readStudioFormValidationErrorFn(validationIssues, "itemUid")}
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
