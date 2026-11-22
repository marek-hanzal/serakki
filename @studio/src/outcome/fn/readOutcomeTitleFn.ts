import type { readOutcomePresentationFn } from "~studio/outcome/fn/readOutcomePresentationFn";

/** One Outcome row title for the Edit list and the read-only View, numbered in authored order. */
export const readOutcomeTitleFn = (
	index: number,
	{ label }: Pick<readOutcomePresentationFn.Output, "label">,
): string => `Outcome ${index + 1} — ${label}`;
