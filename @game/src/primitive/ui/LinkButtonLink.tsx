import { createLink } from "@tanstack/react-router";
import { LinkButtonClassName } from "~/primitive/constant/LinkButtonClassName";
import { createButtonAnchorFn } from "./createButtonAnchorFn";
import { createButtonLinkFn } from "./createButtonLinkFn";

const LinkButtonAnchor = createButtonAnchorFn(
	"LinkButtonLink",
	`${LinkButtonClassName} data-[ui-disabled=true]:text-muted data-[ui-disabled=true]:hover:text-muted data-[ui-disabled=true]:hover:no-underline`,
);
const CreatedLinkButtonLink = createLink(LinkButtonAnchor);

/** Renders a routed anchor with the canonical inline-link affordance. */
export const LinkButtonLink = createButtonLinkFn(CreatedLinkButtonLink);
