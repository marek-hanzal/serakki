import { revalidateLogic, type ValidationLogicFn } from "@tanstack/react-form";

const submitValidationFn = revalidateLogic({
	modeAfterSubmission: "submit",
});

/** Save publishes schema errors. An edit clears the same native error slot for the whole draft. */
export const validateAuthoringFormFn: ValidationLogicFn = (props) => {
	if (
		props.event.type !== "change" ||
		props.event.async ||
		props.form.state.errorMap.onDynamic === undefined
	)
		return submitValidationFn(props);

	return submitValidationFn({
		...props,
		runValidation: ({ form, validators }) =>
			props.runValidation({
				form,
				validators: [
					...validators,
					{
						cause: "dynamic",
						fn: () => undefined,
					},
				],
			}),
	});
};
