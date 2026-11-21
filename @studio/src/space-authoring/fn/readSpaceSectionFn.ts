import { SpaceSectionOptions } from "~studio/space-authoring/constant/SpaceSectionOptions";
import type { SpaceSection } from "~studio/space-authoring/type/SpaceSection";

/** Resolves an untrusted route segment to a Space section; unknown segments read as `general`. */
export const readSpaceSectionFn = (value: unknown): SpaceSection =>
	SpaceSectionOptions.find((option) => option.value === value)?.value ?? "general";
