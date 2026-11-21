import { createContext } from "react";
import type { useSettingsModel } from "~studio/settings/ui/useSettingsModel";

export const ModelContext = createContext<useSettingsModel.Output | undefined>(undefined);
