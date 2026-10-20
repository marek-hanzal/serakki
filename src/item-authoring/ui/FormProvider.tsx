import { type PropsWithChildren } from "react";

import { FormContext } from "~/item-authoring/ui/FormContext";

export const FormProvider = ({
	children,
	value,
}: PropsWithChildren<{
	readonly value: FormContext.Session;
}>) => <FormContext value={value}>{children}</FormContext>;
