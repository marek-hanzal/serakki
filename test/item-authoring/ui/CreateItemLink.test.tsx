// @vitest-environment jsdom

import { act } from "react";
import { afterEach, expect, it } from "vitest";
import { createFixtureFn } from "./CreateItemLink.test/fixture";

let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
});

it.each([
	"c",
	"n",
])("opens the current Item seed with %s while leaving typing alone", async (key) => {
	const initialPath = `/desktop/studio/create-a/${key === "n" ? "editor/items/list" : "artwork/art-a/detail/overview"}`;
	fixture = await createFixtureFn({
		initialPath,
	});
	const f = fixture;
	const input = document.createElement("input");
	document.body.append(input);
	const pressFn = (target: EventTarget) =>
		act(async () => {
			target.dispatchEvent(
				new KeyboardEvent("keydown", {
					key,
					bubbles: true,
					cancelable: true,
				}),
			);
		});
	try {
		await pressFn(input);
		expect(f.router.state.location.pathname).toBe(initialPath);
		await pressFn(document);
		expect(f.router.state.location.pathname).toMatch(
			/^\/desktop\/studio\/create-a\/editor\/items\/[^/]+\/form\/identity$/,
		);
		expect(f.router.state.location.search).toEqual(
			key === "n"
				? {
						create: true,
					}
				: {
						create: true,
						defaultTitle: "art-a",
						resourceUid: "art-a",
					},
		);
	} finally {
		input.remove();
	}
});
