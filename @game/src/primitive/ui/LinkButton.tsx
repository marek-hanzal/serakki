import { LinkButtonClassName } from "~/primitive/constant/LinkButtonClassName";
import { createButtonFn } from "./createButtonFn";

/** Renders a native button with the canonical inline-link affordance. */
export const LinkButton = createButtonFn("LinkButton", LinkButtonClassName);
