import { createContext } from "react";
import type { useSettingsModel } from "~/settings/ui/useSettingsModel";

export const ModelContext = createContext<useSettingsModel.Output | undefined>(undefined);
