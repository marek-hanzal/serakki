import { ItemSections } from "~studio/item-authoring/constant/ItemSections";
import type { SectionId } from "~studio/item-authoring/type/SectionId";

/** Resolves an untrusted route segment to an Item section of the View or the Edit form. */
export const readSectionIdFn = (value: unknown, mode: "detail" | "form" = "detail"): SectionId =>
	ItemSections.find(
		(section) => section.value === value && (mode === "detail" || section.value !== "delete"),
	)?.value ?? "identity";
