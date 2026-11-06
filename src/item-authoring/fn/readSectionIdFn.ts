import { readSectionsFn } from "~/item-authoring/fn/readSectionsFn";
import type { SectionId } from "~/item-authoring/type/SectionId";

/** Resolves an untrusted route segment to an available Item section. */
export const readSectionIdFn = (value: unknown, mode: "detail" | "form" = "detail"): SectionId =>
	value === "conditions"
		? "conditions"
		: (readSectionsFn(mode).find((section) => section.id === value)?.id ?? "identity");
