import { type PropsWithChildren } from "react";
import type { useSettingsModel } from "~/application-settings/ui/useSettingsModel";
import { ModelContext } from "~/application-settings/ui/ModelContext";

export const ModelProvider = ({
	children,
	model,
}: PropsWithChildren<{
	readonly model: useSettingsModel.Output;
}>) => <ModelContext value={model}>{children}</ModelContext>;
