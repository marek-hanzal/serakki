import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { HostedAccountRouter } from "~/account-navigation/config/HostedAccountRouter";
import { createHostedAccountLoginNavigationFx } from "~/account-navigation/fx/createHostedAccountLoginNavigationFx";

it("reads the current document only for a login return and preserves its exact reserved and Unicode URL", () => {
	let current = "https://game.serakki.test/?packageId=old";
	const readCurrentUrlFn = vi.fn(() => current);
	const replaceFn = vi.fn();
	const navigation = Effect.runSync(
		createHostedAccountLoginNavigationFx({
			myOrigin: "https://my.serakki.test",
			readCurrentUrlFn,
			replaceFn,
		}),
	);
	expect(readCurrentUrlFn).not.toHaveBeenCalled();
	current =
		"https://studio.serakki.test/editor/~%22a%5Cu002eb%20%2F%20%3F%23%C5%BE%22/editor/items/list/?raw=a+b%20c&name=žluťoučký#notes%2Fone";
	navigation.requestLoginFn({
		returnToCurrent: true,
	});
	expect(readCurrentUrlFn).toHaveBeenCalledTimes(1);
	const href = replaceFn.mock.calls[0]?.[0];
	if (typeof href !== "string") throw new Error("No account document replacement.");
	expect(new URL(href).origin).toBe("https://my.serakki.test");
	expect(
		HostedAccountRouter.matchRoutes(
			HostedAccountRouter.buildLocation({
				href,
			}),
		).at(-1),
	).toMatchObject({
		routeId: "/login",
		search: {
			return: current,
		},
	});
	navigation.requestLoginFn({
		returnToCurrent: false,
	});
	expect(readCurrentUrlFn).toHaveBeenCalledTimes(1);
	expect(replaceFn.mock.calls[1]?.[0]).toBe("https://my.serakki.test/login/");
});
