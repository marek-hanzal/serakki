import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { bootstrapTranslationFx } from "~/translation/fx/bootstrapTranslationFx";
import { translator } from "~/translation/service/translator";

describe("bootstrapTranslationFx", () => {
	it("reads platform preferences and publishes the negotiated process translator", async () => {
		const readPreferredLanguagesFn = vi.fn(() =>
			Promise.resolve([
				"cs-CZ",
				"en-GB",
			]),
		);

		const result = await Effect.runPromise(
			bootstrapTranslationFx({
				readPreferredLanguagesFn,
			}),
		);

		expect(readPreferredLanguagesFn).toHaveBeenCalledOnce();
		expect(result.translator).toBe(translator);
		expect(translator.textFn("Synthetic missing key", "Synthetic fallback")).toBe(
			"Synthetic fallback",
		);
	});
});
