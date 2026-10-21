import { Effect } from "effect";
import { expect, it } from "vitest";
import { resolveAuthReturnFx } from "~/authentication/fx/resolveAuthReturnFx";

import { getRouter } from "~/router";

const router = getRouter();
const origins = [
	"https://my.serakki.test",
	"https://studio.serakki.test",
	"https://game.serakki.test",
];
const fallback = "https://my.serakki.test/";

it("preserves exact trusted product path, query and content hash without reserializing them", () => {
	for (const value of [
		"https://studio.serakki.test/editor/%22a.b%20%2F%20c%3F%23%22/editor/items/list/?sort=name&raw=a+b%20c#notes%2Fone",
		"https://game.serakki.test/login/?newGame=true#board",
	])
		expect(
			Effect.runSync(
				resolveAuthReturnFx({
					router,
					value,
					origins,
					fallback,
				}),
			),
		).toBe(value);
});

it("rejects foreign origins, URL credentials and Router-recognized account entry loops", () => {
	for (const value of [
		"//studio.serakki.test/",
		"https://studio.serakki.test.evil.test/editor/a/",
		"https://user:secret@studio.serakki.test/editor/a/",
		"https://my.serakki.test/register/",
		"https://my.serakki.test/my/welcome",
		"https://my.serakki.test/%6cogin/?return=example#anything",
	])
		expect(
			Effect.runSync(
				resolveAuthReturnFx({
					router,
					value,
					origins,
					fallback,
				}),
			),
		).toBe(fallback);
});

it("binds relative Router return locations to the application origin without allowing entry loops", () => {
	const location = "/my/mini/claim";
	expect(
		Effect.runSync(
			resolveAuthReturnFx({
				router,
				value: location,
				origins,
				fallback,
			}),
		),
	).toBe(`https://my.serakki.test${location}`);
	for (const value of [
		"/login?return=/my/dashboard",
	]) {
		expect(
			Effect.runSync(
				resolveAuthReturnFx({
					router,
					value,
					origins,
					fallback,
				}),
			),
		).toBe(fallback);
	}
});
