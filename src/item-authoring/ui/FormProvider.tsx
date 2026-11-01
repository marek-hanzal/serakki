import { type PropsWithChildren } from "react";
import { useStore } from "@tanstack/react-form";
import { LineAuthoringContext } from "~/production-authoring/ui/LineAuthoringContext";

import { FormContext } from "~/item-authoring/ui/FormContext";

export const FormProvider = ({
	children,
	value,
}: PropsWithChildren<{
	readonly value: FormContext.Session;
}>) => {
	const values = useStore(value.form.store, (state) => state.values);
	const submissionAttempts = useStore(value.form.store, (state) => state.submissionAttempts);
	return (
		<FormContext value={value}>
			<LineAuthoringContext
				value={{
					definitions: values,
					selfItem: values,
					values,
					validationIssues: value.validationIssues,
					submissionAttempts,
					selection: value,
				}}
			>
				{children}
			</LineAuthoringContext>
		</FormContext>
	);
};
