import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
	vi.unstubAllEnvs();
	vi.resetModules();
});

it("keeps Mini UI, structured data and compiled HTML/text mail behind the selected deployment's Hub admission", async () => {
	const origin = "https://dev.example.test";
	vi.stubEnv("VITE_SERAKKI_APP_ORIGIN", origin);
	vi.stubEnv("SERAKKI_APP_ORIGIN", origin);
	vi.resetModules();
	const { miniDownloadPlatforms } = await import("~/site-download/config/miniDownloadPlatforms");
	const { readHomeStructuredDataFn } = await import("~/site-head/fn/readHomeStructuredDataFn");
	const { compileAccountMailTemplatesFx } = await import(
		"~/authentication-mail-build/fx/compileAccountMailTemplatesFx"
	);
	const { welcome } = await Effect.runPromise(compileAccountMailTemplatesFx());
	for (const platform of miniDownloadPlatforms) {
		expect(platform.href).toMatch(new RegExp(`^${origin}/my/downloads#serakki-mini-`));
		expect(platform.alternativeHref).toMatch(
			new RegExp(`^${origin}/my/downloads#serakki-mini-`),
		);
		expect(JSON.stringify(readHomeStructuredDataFn())).toContain(platform.href);
		expect(welcome.html).toContain(platform.href);
		expect(welcome.text).toContain(platform.href);
	}
});
