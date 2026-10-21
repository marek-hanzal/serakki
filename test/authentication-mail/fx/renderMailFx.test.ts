// @vitest-environment jsdom
import { Effect } from "effect";
import { expect, it } from "vitest";

import { renderAuthMailFx } from "~/authentication-mail/fx/renderAuthMailFx";

it("keeps account values separate when reusing a compiled template", async () => {
	const first = {
		name: "First account",
		email: "first@example.test",
		otp: "012345",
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
		first.email,
		first.otp,
	]) {
		expect(second.html).not.toContain(value);
		expect(second.text).not.toContain(value);
	}
});
