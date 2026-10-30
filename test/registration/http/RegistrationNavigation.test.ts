import { expect, it } from "vitest";
import {
	sessionCookie,
	createCloudFixtureFn,
} from "~test/authentication/http/CloudServerFns.test/fixture";

it("rejects missing registration declarations and caller-supplied roles before sending any email", async () => {
	const fixture = await createCloudFixtureFn();
	const { registrationRequestFn } = await import("~/registration/serverfn/registrationRequestFn");
	for (const body of [
		{
			email: "player@example.test",
			terms: false,
			adult: true,
		},
		{
			email: "player@example.test",
			terms: true,
			adult: false,
		},
		{
			email: "player@example.test",
			terms: true,
		},
		{
			email: "player@example.test",
			terms: true,
			adult: true,
			role: "root",
		},
	])
		expect((await fixture.invokeFn(registrationRequestFn, body)).status).toBe(400);
	expect(fixture.authRequestFn).not.toHaveBeenCalled();
});

it("rejects completion without a current verified identity before unavailable persistence", async () => {
	const fixture = await createCloudFixtureFn();
	const { registrationCompleteFn } = await import(
		"~/registration/serverfn/registrationCompleteFn"
	);
	for (const mode of [
		"none",
		"unavailable",
	] as const) {
		fixture.state.mode = mode;
		const response = await fixture.invokeFn(registrationCompleteFn);
		expect(response.status).toBe(mode === "unavailable" ? 503 : 401);
		expect(response.headers.getSetCookie()).toEqual([]);
	}
});

it("preserves session refresh cookies when account settlement fails", async () => {
	const fixture = await createCloudFixtureFn({
		mockUserAdmission: true,
		connectionString: "postgresql://missing@127.0.0.1:1/missing",
		sessionCookies: [
			`${sessionCookie}; Path=/; HttpOnly; Secure`,
		],
	});
	const { registrationCompleteFn } = await import(
		"~/registration/serverfn/registrationCompleteFn"
	);
	const response = await fixture.invokeFn(registrationCompleteFn);
	expect(response.status).toBe(503);
	expect(response.headers.getSetCookie()).toEqual(
		expect.arrayContaining([
			expect.stringContaining(sessionCookie),
		]),
	);
});
