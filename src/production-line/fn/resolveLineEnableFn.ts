import { resolveActionEnableFn } from "~/production-action/fn/resolveActionEnableFn";
import type { lineRuleFx } from "~/production-line/fx/lineRuleFx";
import type { LineSchema } from "~/production-line/schema/LineSchema";

/** Interprets evaluated enable gates and disable vetoes for one line run. */
export const resolveLineEnableFn = ({
	line,
	rules,
}: {
	readonly line: Pick<LineSchema.Type, "enable">;
	readonly rules: readonly lineRuleFx.Result[];
}) =>
	resolveActionEnableFn({
		enable: line.enable,
		rules: rules.filter((rule) => rule.type === "enable" || rule.type === "disable"),
	});
