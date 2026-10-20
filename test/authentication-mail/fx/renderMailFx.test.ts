// @vitest-environment jsdom
import { Effect } from "effect";
import { expect, it, vi } from "vitest";

import { renderAuthMailFx } from "~/authentication-mail/fx/renderAuthMailFx";

it("escapes account values without interpreting templates or fetching code contents", async () => {
	const fetchFn = vi.fn<typeof fetch>();
	vi.stubGlobal("fetch", fetchFn);
	const name =
		'Serakki <img src="x" onerror="alert(1)"> & friends {{= it.otp }} <% throw new Error("injected") %>';
	const content = await Effect.runPromise(
		renderAuthMailFx({
			name,
			email: "player@example.test",
			otp: "012345",
		}),
	);
	const document = new DOMParser().parseFromString(content.html, "text/html");
	expect(document.body.textContent).toContain(name);
	expect(document.body.textContent).toContain("012345");
	expect(document.querySelector("img, script, [onerror]")).toBeNull();
	expect(content.text).toContain("012345");
	expect(fetchFn).not.toHaveBeenCalled();
});

it("keeps account values and optional artwork separate when reusing a compiled template", async () => {
	const first = {
		name: "First account",
		email: "first@example.test",
		otp: "012345",
		artworkUrl: "https://cdn.dev.serakki.test/first-artwork.png",
	};
	await Effect.runPromise(renderAuthMailFx(first));
	const second = await Effect.runPromise(
		renderAuthMailFx({
			name: "Second & <account>",
			email: "second@example.test",
			otp: "098765",
		}),
	);
	const document = new DOMParser().parseFromString(second.html, "text/html");
	expect(document.body.textContent).toContain("Second & <account>");
	expect(document.body.textContent).toContain("second@example.test");
	expect(document.body.textContent).toContain("098765");
	expect(second.text).toContain("Second & <account>");
	for (const value of [
		first.name,
		first.email,
		first.otp,
		first.artworkUrl,
	]) {
		expect(second.html).not.toContain(value);
		expect(second.text).not.toContain(value);
	}
});
