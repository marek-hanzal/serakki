import { ButtonStyle } from "~/primitive/constant/ButtonStyle";
import { createButtonFn } from "./createButtonFn";

/** Renders the canonical destructive game action on a native button. */
export const DangerButton = createButtonFn(
	"DangerButton",
	`${ButtonStyle.base} ${ButtonStyle.variants.danger}`,
);
