import { useContext } from "react";
import { ModelContext } from "~studio/application-settings/ui/ModelContext";

export const useModelContext = () => {
	const model = useContext(ModelContext);
	if (model === undefined) throw new Error("Settings model is unavailable.");
	return model;
};
