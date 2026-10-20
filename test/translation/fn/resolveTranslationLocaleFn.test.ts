import { describe, expect, it } from "vitest";

import { resolveTranslationLocaleFn } from "~/translation/fn/resolveTranslationLocaleFn";

describe("resolveTranslationLocaleFn", () => {
	it("falls back when OS preferences are malformed or unavailable", () => {
		expect(
			resolveTranslationLocaleFn({
				availableLocales: [
					"en",
					"de",
				],
				fallbackLocale: "en",
				preferredLocales: [
					"not_a_locale",
					"ja-JP",
				],
			}),
		).toBe("en");
	});
});
