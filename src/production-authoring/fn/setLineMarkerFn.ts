import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { LineTriggerEnumSchema } from "~/production-line/schema/LineTriggerEnumSchema";

/** Keeps manual Default exclusive; triggered lines cannot be selected for manual production. */
export const setLineMarkerFn = (
	lines: ReadonlyArray<ProductionDraft.Line>,
	index: number,
	value: boolean,
): ProductionDraft.Line[] =>
	lines.map((line, lineIndex) => ({
		...line,
		default:
			lineIndex === index
				? value && line.trigger === LineTriggerEnumSchema.enum.manual
				: !value && line.default,
	}));
