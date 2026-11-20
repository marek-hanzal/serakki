import type { CursorSemantic } from "~/primitive/type/CursorSemantic";

export namespace readControlCursorSemanticFn {
	export type Intent = Extract<CursorSemantic, "pointer" | "progress" | "wait" | "not-allowed">;
}

export const readControlCursorSemanticFn = ({
	disabled = false,
	intent = "pointer",
}: {
	readonly disabled?: boolean;
	readonly intent?: readControlCursorSemanticFn.Intent;
}): readControlCursorSemanticFn.Intent => {
	if (!disabled) return intent;
	return intent === "progress" || intent === "wait" ? intent : "not-allowed";
};
