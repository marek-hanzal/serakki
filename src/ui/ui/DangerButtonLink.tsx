import { createLink } from "@tanstack/react-router";
import { createButtonAnchorFn } from "./createButtonAnchorFn";
import { createButtonLinkFn } from "./createButtonLinkFn";

const DangerButtonAnchor = createButtonAnchorFn("DangerButtonAnchor", "danger");
const CreatedDangerButtonLink = createLink(DangerButtonAnchor);

/** Renders the canonical destructive game action with TanStack Router Link semantics. */
export const DangerButtonLink = createButtonLinkFn(CreatedDangerButtonLink);
