import { resolveLineEnableFn } from "~/production-line/fn/resolveLineEnableFn";
import type { lineRuleFx } from "~/production-line/fx/lineRuleFx";
import type { LineSchema } from "~/production-line/schema/LineSchema";

/** Explain only the first blocker in authored order, even when it has no hint. */
export const readLineBlockingHintFn = ({
	line,
	rules,
	visible,
}: {
	readonly line: Pick<LineSchema.Type, "enable" | "rules">;
	readonly rules: readonly lineRuleFx.Result[];
	readonly visible: boolean;
}): string | undefined => {
	const enabled = resolveLineEnableFn({
		line,
		rules,
	});
	if (visible && enabled) return undefined;
	const blocker = line.rules.find((rule, index) => {
		const evaluated = rules[index];
		return (
			evaluated?.type === rule.type &&
			((!visible && rule.type === "hide" && evaluated.active) ||
				(!enabled &&
					((rule.type === "enable" && !evaluated.active) ||
						(rule.type === "disable" && evaluated.active))))
		);
	});
	return blocker?.hint?.trim() || undefined;
};
