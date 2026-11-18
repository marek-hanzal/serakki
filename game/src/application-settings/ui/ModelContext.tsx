import { createContext } from "react";
import type { useSettingsModel } from "~/application-settings/ui/useSettingsModel";

export const ModelContext = createContext<useSettingsModel.Output | undefined>(undefined);
