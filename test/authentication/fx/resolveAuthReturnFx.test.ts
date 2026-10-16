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
		"https://my.serakki.test/catalog/",
		"https://my.serakki.test/login/missing/?return=example#help",
		"https://studio.serakki.test/editor/%22a.b%20%2F%20c%3F%23%22/editor/items/list/?sort=name&raw=a+b%20c#notes%2Fone",
		"https://game.serakki.test/settings/?packageId=~%22a%5Cu002eb%22&newGame=true#help",
		"https://game.serakki.test/login/?newGame=true#board",
		"https://game.serakki.test/register/?newGame=true",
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
		undefined,
		"invalid",
		"//studio.serakki.test/",
		"https://studio.serakki.test.evil.test/editor/a/",
		"https://user:secret@studio.serakki.test/editor/a/",
		"http://studio.serakki.test/editor/a/",
		"https://my.serakki.test/login/",
		"https://my.serakki.test/login?return=example",
		"https://my.serakki.test/register/",
		"https://my.serakki.test/register?complete=1",
		"https://my.serakki.test/%6cogin/?return=example#anything",
		"https://my.serakki.test/%72egister/?complete=1",
		"https://my.serakki.test/LOGIN/",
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
	const location = "/my/game/example/settings?tab=sound#mix";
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
		"/register?complete=1",
		"//my.serakki.test/my/dashboard",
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
