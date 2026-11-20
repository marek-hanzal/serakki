import { createLink } from "@tanstack/react-router";
import { createButtonAnchorFn } from "~/primitive/ui/createButtonAnchorFn";
import { createButtonLinkFn } from "~/primitive/ui/createButtonLinkFn";

const ButtonAnchor = createButtonAnchorFn("ButtonAnchor", "default");
const CreatedButtonLink = createLink(ButtonAnchor);

/** Renders the canonical neutral game action with TanStack Router Link semantics. */
export const ButtonLink = createButtonLinkFn(CreatedButtonLink);
