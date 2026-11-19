import { createContext } from "react";
import type { useSettingsModel } from "~studio/application-settings/ui/useSettingsModel";

export const ModelContext = createContext<useSettingsModel.Output | undefined>(undefined);
