import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createTranslatorFn } from "~/translation/fn/createTranslatorFn";
import { bootstrapTranslationFx } from "~/translation/fx/bootstrapTranslationFx";
import { translator } from "~/translation/service/translator";

describe("bootstrapTranslationFx", () => {
	it("retains one reader while catalog replacement waits for its install effect", () => {
		const textFn = translator.textFn;
		const first = createTranslatorFn({
			translations: {
				key: {
					value: "first",
				},
			},
		});
		const second = createTranslatorFn({
			translations: {
				key: {
					value: "second",
				},
			},
		});
		Effect.runSync(translator.installFx(first));

		const replacementFx = translator.installFx(second);
		expect(textFn("key")).toBe("first");
		Effect.runSync(replacementFx);

		expect(translator.textFn).toBe(textFn);
		expect(textFn("key")).toBe("second");
	});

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
