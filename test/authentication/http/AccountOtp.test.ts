import { expect, it } from "vitest";
import { Effect } from "effect";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import { createCloudFixtureFn, appOrigin } from "./CloudServerFns.test/fixture";

it("lands a verified sign-in on Hub while retaining an explicit product return", async () => {
	const fixture = await createCloudFixtureFn({
		registrationRegistered: true,
	});
	const input = {
		intent: "login",
		email: "player@example.test",
		otp: "012345",
	};
	const response = await fixture.invokeFn(fixture.auth.authVerifyOtpFn, input);
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({
		destination: `${appOrigin}/my/hub`,
	});
	const returnTo = "/my/studio/example/items/list";
	const resumed = await fixture.invokeFn(fixture.auth.authVerifyOtpFn, {
		...input,
		return: returnTo,
	});
	expect(resumed.status).toBe(200);
	expect(await resumed.json()).toEqual({
		destination: `${appOrigin}${returnTo}`,
	});
});

it("forwards only session cookies and preserves Mini's claim through registration welcome after native OTP verification", async () => {
	const fixture = await createCloudFixtureFn();
	fixture.state.sendCookies = [
		"session=verified; Path=/; HttpOnly; Secure",
	];
	const response = await fixture.invokeFn(fixture.auth.authVerifyOtpFn, {
		intent: "registration",
		email: "player@example.test",
		otp: "012345",
		return: `${appOrigin}/my/mini/claim`,
	});
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({
		destination: `${appOrigin}/my/welcome?return=${encodeURIComponent(`${appOrigin}/my/mini/claim`)}`,
	});
	expect(response.headers.getSetCookie()).toEqual(fixture.state.sendCookies);
	expect(fixture.authRequestFn.mock.calls[0]?.[0]).toBe("sign-in/email-otp");
	expect(await fixture.authRequestFn.mock.calls[0]?.[1].json()).toEqual({
		email: "player@example.test",
		otp: "012345",
	});
	fixture.state.sendStatus = 400;
	const rejected = await fixture.invokeFn(fixture.auth.authVerifyOtpFn, {
		intent: "registration",
		email: "player@example.test",
		otp: "012345",
	});
	expect(rejected.status).toBe(400);
	expect(rejected.headers.getSetCookie()).toEqual([]);
	fixture.authRequestFn.mockImplementationOnce(() =>
		Effect.fail(
			new HostedAuthError({
				reason: "overcrowded",
			}),
		),
	);
	const full = await fixture.invokeFn(fixture.auth.authVerifyOtpFn, {
		intent: "registration",
		email: "player@example.test",
		otp: "012345",
	});
	expect(full.status).toBe(409);
	expect(full.headers.getSetCookie()).toEqual([]);
});

it("rejects identity injection and foreign-origin verification before native OTP consumption", async () => {
	const fixture = await createCloudFixtureFn();
	const input = {
		intent: "registration",
		email: "player@example.test",
		otp: "012345",
	};
	for (const body of [
		{
			...input,
			role: "root",
		},
		{
			...input,
			user: "other",
		},
		{
			...input,
			otp: "1234567",
		},
	]) {
		expect((await fixture.invokeFn(fixture.auth.authVerifyOtpFn, body)).status).toBe(400);
	}
	expect(
		(
			await fixture.invokeFn(
				fixture.auth.authVerifyOtpFn,
				input,
				fixture.requestFn("POST", "https://foreign.test"),
			)
		).status,
	).toBe(403);
	expect(fixture.authRequestFn).not.toHaveBeenCalled();
});
