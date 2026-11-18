import { createContext } from "react";
import type { PackageGameEngine } from "~/installed-game/type/PackageGameEngine";

/** Installed-package-only capability published by its route owner. */
export const PackageGameEngineContext = createContext<PackageGameEngine | undefined>(undefined);
