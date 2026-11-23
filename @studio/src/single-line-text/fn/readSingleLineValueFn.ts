import { escapeJsonLineSeparatorsFn } from "~studio/single-line-text/fn/escapeJsonLineSeparatorsFn";

/** Quote values that could break a text row or look like an already quoted value. */
export const readSingleLineValueFn = (candidate: string | number) => {
	const value = String(candidate);
	return /[\r\n\v\f\u001c-\u001e\u0085\u2028\u2029]/u.test(value) || value.startsWith('"')
		? escapeJsonLineSeparatorsFn(JSON.stringify(value))
		: value;
};
