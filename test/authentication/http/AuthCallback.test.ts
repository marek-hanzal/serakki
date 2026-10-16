import { expect, it } from "vitest";
import { appOrigin, sessionCookie, createCloudFixtureFn } from "./CloudServerFns.test/fixture";

it("routes provider failures to the correct clean notice and preserves a catalog destination", async () => {
	const fixture = await createCloudFixtureFn();
	const destination = `${appOrigin}/my/dashboard/catalog`;
	for (const [path, callbackFn, notice] of [
		[
			"/api/auth/callback",
			fixture.authCallbackFn,
			"/login/link-expired",
		],
		[
			"/api/registration/callback",
			fixture.registrationCallbackFn,
			"/register/link-expired",
		],
	] as const) {
		const response = await callbackFn(
			new Request(
				`${appOrigin}${path}?error=INVALID_TOKEN&error_description=provider-message&return=${encodeURIComponent(destination)}`,
				{
					headers: {
						Cookie: sessionCookie,
					},
				},
			),
		);
		const location = new URL(response.headers.get("location") ?? "");
		expect(location.pathname).toBe(notice);
		expect([
			...location.searchParams,
		]).toEqual([
			[
				"return",
				destination,
			],
		]);
		expect(response.headers.getSetCookie()).toEqual([]);
	}
	expect(fixture.sessionFn).not.toHaveBeenCalled();
	expect(fixture.authRequestFn).not.toHaveBeenCalled();
});

it("preserves the exact admitted product return URL and sends unsafe or account-entry loops to the dashboard", async () => {
	const fixture = await createCloudFixtureFn();
	const destination = `${appOrigin}/my/studio/~%22a%5Cu002eb%20%2F%20%3F%23%22/editor/items/list?raw=a+b%20c#notes%2Fone`;
	const callbackFn = (value: string) =>
		fixture.authCallbackFn(
			new Request(`${appOrigin}/api/auth/callback?return=${encodeURIComponent(value)}`, {
				headers: {
					Cookie: sessionCookie,
				},
			}),
		);
	expect((await callbackFn(destination)).headers.get("location")).toBe(destination);
	for (const value of [
		`${appOrigin}/%6cogin`,
		`${appOrigin}/register/finish`,
		"https://foreign.test/",
		`https://user:secret@${new URL(appOrigin).host}/my/studio/a`,
	])
		expect((await callbackFn(value)).headers.get("location")).toBe(`${appOrigin}/my/dashboard`);
});
