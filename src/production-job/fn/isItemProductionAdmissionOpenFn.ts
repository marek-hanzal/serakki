import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

/** Only an awake Board identity accepts new Production intent. */
export const isItemProductionAdmissionOpenFn = (item: RuntimeItemSchema.Type): boolean =>
	item.location.scope === "board";
