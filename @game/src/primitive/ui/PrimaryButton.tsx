import { ButtonStyle } from "~/primitive/constant/ButtonStyle";
import { createButtonFn } from "./createButtonFn";

/** Renders the canonical primary game action on a native button. */
export const PrimaryButton = createButtonFn(
	"PrimaryButton",
	`${ButtonStyle.base} ${ButtonStyle.variants.primary}`,
);
