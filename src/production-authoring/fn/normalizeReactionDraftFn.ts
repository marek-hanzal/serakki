import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { normalizeLineDraftFn } from "./normalizeLineDraftFn";

export const normalizeReactionDraftFn = (reaction: ProductionDraft.Reaction) =>
	reaction.type === "sequence"
		? reaction
		: {
				...reaction,
				lines: reaction.lines.map(normalizeLineDraftFn),
			};
