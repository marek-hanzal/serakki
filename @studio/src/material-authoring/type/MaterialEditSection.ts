import type { MaterialSectionOptions } from "~studio/material-authoring/constant/MaterialSectionOptions";

/** A Material section with channel values; Delete is reached only from the View. */
export type MaterialEditSection = Exclude<
	(typeof MaterialSectionOptions)[number]["value"],
	"delete"
>;
