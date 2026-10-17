// @vitest-environment jsdom
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { compileMailFx } from "~/authentication-mail-build/fx/compileMailFx";
import { renderAuthMailFx } from "~/authentication-mail/fx/renderAuthMailFx";
import { renderWelcomeMailFx } from "~/authentication-mail/fx/renderWelcomeMailFx";

it("keeps long one-time URLs exact in both links and text without interpreting values as markup or fetching them", async () => {
	const fetchFn = vi.fn<typeof fetch>();
	vi.stubGlobal("fetch", fetchFn);
	const name = 'Serakki <img src="x" onerror="alert(1)"> & friends {{url}}';
	const url = `https://dev.serakki.test/api/auth/magic-link/verify?token=synthetic&callbackURL=${encodeURIComponent(`https://dev.serakki.test/my/dashboard?value=${"long-return-".repeat(350)}`)}&quote="'<>`;
	for (const registration of [
		false,
		true,
	]) {
		const content = await Effect.runPromise(
			renderAuthMailFx({
				name,
				email: "player@example.test",
				url,
				registration,
			}),
		);
		const document = new DOMParser().parseFromString(content.html, "text/html");
		expect(
			Array.from(document.querySelectorAll("a"), (link) => link.getAttribute("href")),
		).toEqual([
			url,
			url,
		]);
		expect(document.body.textContent).toContain(name);
		expect(document.querySelector("img, script, [onerror]")).toBeNull();
		expect(content.text).toContain(url);
		expect(content.text).toContain(name);
	}
	expect(fetchFn).not.toHaveBeenCalled();
});

it("escapes welcome values and keeps product destinations intact when rendering without artwork", async () => {
	const name = 'Serakki <img src="x" onerror="alert(1)"> & friends';
	const content = await Effect.runPromise(
		renderWelcomeMailFx({
			name,
			email: "player@example.test",
			origin: "https://dev.serakki.test",
		}),
	);
	const document = new DOMParser().parseFromString(content.html, "text/html");
	expect(document.body.textContent).toContain(name);
	expect(document.querySelector("img, script, [onerror]")).toBeNull();
	expect(document.querySelector("a")?.getAttribute("href")).toBe(
		"https://dev.serakki.test/my/dashboard/catalog",
	);
	expect(content.text).toContain(name);
	expect(content.text).toContain("https://dev.serakki.test/my/dashboard/catalog");
});

it("fails closed on invalid MJML without exposing document data in the typed failure", async () => {
	const secret = "synthetic-private-token";
	const result = await Effect.runPromise(
		compileMailFx(`<mjml><mj-body><mj-unknown>${secret}</mj-unknown></mj-body></mjml>`).pipe(
			Effect.result,
		),
	);
	expect(result).toMatchObject({
		_tag: "Failure",
		failure: {
			reason: "unavailable",
		},
	});
	expect(JSON.stringify(result)).not.toContain(secret);
});
