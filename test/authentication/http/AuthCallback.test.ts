import { expect, it } from "vitest";
import { appOrigin, sessionCookie, createCloudFixtureFn } from "./CloudServerFns.test/fixture";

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
		`${appOrigin}/register?complete=1`,
		"https://foreign.test/",
		`https://user:secret@${new URL(appOrigin).host}/my/studio/a`,
	])
		expect((await callbackFn(value)).headers.get("location")).toBe(`${appOrigin}/my/dashboard`);
});

it("exchanges a magic-link verifier without browser cookies and preserves the exact return URL", async () => {
	const fixture = await createCloudFixtureFn();
	const destination = `${appOrigin}/my/studio/project/editor?raw=a+b%20c#notes%2Fone`;
	const callback = `${appOrigin}/api/auth/callback?return=${encodeURIComponent(destination)}`;
	const exchanged = await fixture.authCallbackFn(
		new Request(`${callback}&neon_auth_session_verifier=valid-verifier`),
	);
	expect(exchanged.headers.get("location")).toBe(callback);
	expect(exchanged.headers.getSetCookie()[0]).toContain(sessionCookie);
	const completed = await fixture.authCallbackFn(
		new Request(callback, {
			headers: {
				Cookie: sessionCookie,
			},
		}),
	);
	expect(completed.headers.get("location")).toBe(destination);
});
