import { createLink } from "@tanstack/react-router";
import { ButtonStyle } from "~/primitive/constant/ButtonStyle";
import { createButtonAnchorFn } from "~/primitive/ui/createButtonAnchorFn";
import { createButtonLinkFn } from "~/primitive/ui/createButtonLinkFn";

const ButtonAnchor = createButtonAnchorFn(
	"ButtonAnchor",
	`${ButtonStyle.base} ${ButtonStyle.variants.default}`,
);
const CreatedButtonLink = createLink(ButtonAnchor);

/** Renders the canonical neutral game action with TanStack Router Link semantics. */
export const ButtonLink = createButtonLinkFn(CreatedButtonLink);
