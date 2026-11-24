import type { z } from "zod";
import { ReplaceOutcomeSchema } from "~/outcome/schema/ReplaceOutcomeSchema";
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
			field={ReplaceOutcomeSchema.shape.itemUid}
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
