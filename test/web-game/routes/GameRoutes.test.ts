import { createMemoryHistory } from "@tanstack/react-router";
import { expect, it } from "vitest";
import { getRouter } from "../../../web/game/src/router";

it("preserves exact native parent identities through deep entry, reload and typed child navigation", async () => {
	for (const packageId of [
		"123",
		"true",
		'\"quoted\"',
		"project.with.dot",
		".",
		"..",
		"~literal",
		"a/b?#%",
		"unpaired\ud800",
	]) {
		const router = getRouter();
		router.update({
			history: createMemoryHistory({
				initialEntries: [
					"/",
				],
			}),
		});
		const entry = router.buildLocation({
			to: "/$packageId/settings/",
			params: {
				packageId,
			},
			search: {
				newGame: true,
			},
		});
		expect(entry.pathname).not.toContain(".");
		router.update({
			history: createMemoryHistory({
				initialEntries: [
					entry.href,
				],
			}),
		});
		await router.load();
		expect(router.state.matches.at(-1)?.params.packageId).toBe(packageId);
		expect(router.state.matches.at(-1)?.search).toEqual({
			newGame: true,
		});
		const consumed = router.buildLocation({
			to: "/$packageId/settings/",
			params: {
				packageId,
			},
			search: {},
		});
		expect(new URL(consumed.href, "https://game.test").searchParams.has("newGame")).toBe(false);
		router.update({
			history: createMemoryHistory({
				initialEntries: [
					consumed.href,
				],
			}),
		});
		await router.load();
		expect(router.state.matches.at(-1)?.params.packageId).toBe(packageId);
		const board = router.buildLocation({
			to: "/$packageId/",
			params: {
				packageId,
			},
			search: {},
		});
		expect(board.pathname).not.toContain(".");
		router.update({
			history: createMemoryHistory({
				initialEntries: [
					board.href,
				],
			}),
		});
		await router.load();
		expect(router.state.matches.at(-1)?.params.packageId).toBe(packageId);
		expect(router.state.location.pathname.endsWith("/")).toBe(true);
	}
});
