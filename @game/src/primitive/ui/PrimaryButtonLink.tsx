import { createLink } from "@tanstack/react-router";
import { ButtonStyle } from "~/primitive/constant/ButtonStyle";
import { createButtonAnchorFn } from "./createButtonAnchorFn";
import { createButtonLinkFn } from "./createButtonLinkFn";

const PrimaryButtonAnchor = createButtonAnchorFn(
	"PrimaryButtonAnchor",
	`${ButtonStyle.base} ${ButtonStyle.variants.primary}`,
);
const CreatedPrimaryButtonLink = createLink(PrimaryButtonAnchor);

/** Renders the canonical primary game action with TanStack Router Link semantics. */
export const PrimaryButtonLink = createButtonLinkFn(CreatedPrimaryButtonLink);
