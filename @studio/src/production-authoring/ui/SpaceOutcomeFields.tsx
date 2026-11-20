import type { z } from "zod";
import type { SpaceOutcomeSchema } from "~/outcome/schema/SpaceOutcomeSchema";
import { SpaceDestinationControl } from "~studio/authoring-form/ui/SpaceDestinationControl";
import { useFormValidationIssues } from "~studio/item-authoring/ui/useFormValidationIssues";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";

export const SpaceOutcomeFields = ({
	onChangeFn,
	value,
}: {
	readonly value: z.infer<typeof SpaceOutcomeSchema>;
	readonly onChangeFn: (value: z.infer<typeof SpaceOutcomeSchema>) => void;
}) => {
	const validationIssues = useFormValidationIssues(value);
	if (value.space === "previous") return null;

	return (
		<SpaceDestinationControl
			kindEditable={false}
			error={readStudioFormValidationErrorFn(validationIssues, "space")}
			value={value.space}
			onChangeFn={(space) =>
				onChangeFn({
					...value,
					space,
				})
			}
		/>
	);
};
