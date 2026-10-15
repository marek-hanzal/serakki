import { expect, it } from "vitest";
import { HostedAccountRouter } from "~/account-navigation/config/HostedAccountRouter";
import { HostedAccountRouteDefinitions } from "~/account-navigation/config/HostedAccountRouteDefinitions";

it("carries the exact foreign product URL through the account route's typed search contract", () => {
	const destination =
		"https://studio.serakki.test/editor/~%22a%5Cu002eb%20%2F%20%3F%23%22/editor/items/list/?raw=a+b%20c#notes%2Fone";
	const location = HostedAccountRouter.buildLocation({
		to: HostedAccountRouteDefinitions.login.path,
		search: {
			return: destination,
			error: "link",
		},
	});
	expect(new URL(location.href, "https://my.serakki.test").origin).toBe(
		"https://my.serakki.test",
	);
	expect(location.pathname).toBe("/login/");
	expect(HostedAccountRouter.matchRoutes(location).at(-1)).toMatchObject({
		routeId: "/login",
		search: {
			return: destination,
			error: "link",
		},
	});
});

it("builds the same completion and sign-out destinations consumed by My's file routes", () => {
	const completed = HostedAccountRouter.buildLocation({
		to: HostedAccountRouteDefinitions.register.path,
		search: {
			complete: 1,
		},
	});
	expect(completed.href).toBe("/register/?complete=1");
	expect(HostedAccountRouter.matchRoutes(completed).at(-1)).toMatchObject({
		routeId: "/register",
		search: {
			complete: 1,
		},
	});
	const login = HostedAccountRouter.buildLocation({
		to: HostedAccountRouteDefinitions.login.path,
		search: {},
	});
	expect(login.href).toBe("/login/");
	expect(
		HostedAccountRouter.buildLocation({
			to: "/",
		}).href,
	).toBe("/");
});
