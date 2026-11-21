import { ButtonStyle } from "~/primitive/constant/ButtonStyle";
import { createButtonFn } from "./createButtonFn";

/** Renders the canonical neutral game action on a native button. */
export const Button = createButtonFn(
	"Button",
	`${ButtonStyle.base} ${ButtonStyle.variants.default}`,
);
