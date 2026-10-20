import { Pool } from "pg";
import { expect, it, vi } from "vitest";
it("keeps native Auth endpoints closed: product ServerFns alone own OTP and session transport", async () => {
	vi.resetModules();
	for (const [key, value] of Object.entries({
		DATABASE_URL: "",
		SERAKKI_APP_ORIGIN: "https://dev.serakki.test",
		SERAKKI_AUTH_SECRET: "auth-dispatch-test-secret-at-least-32-characters",
		SERAKKI_CATALOG_STORAGE: "[]",
		TSS_DEV_SERVER: "true",
	}))
		vi.stubEnv(key, value);
	const connectFn = vi.spyOn(Pool.prototype, "connect");
	const [{ default: app }, { cloudRuntime }] = await Promise.all([
		import("~/server"),
		import("~/application-backend/runtime/cloudRuntime"),
	]);
	try {
		for (const path of [
			"/api/auth/sign-up/email",
			"/api/auth/email-otp/send-verification-otp",
			"/api/auth/sign-in/email-otp",
			"/api/auth/email-otp/create-verification-otp",
			"/api/auth/get-session",
			"/api/auth/sign-out",
			"/api/auth/magic-link/verify",
		]) {
			for (const method of [
				"GET",
				"HEAD",
				"POST",
			]) {
				const response = await app.fetch(
					new Request(new URL(path, "https://dev.serakki.test"), {
						method,
					}),
				);
				expect(response.status).toBe(404);
				expect(response.headers.getSetCookie()).toEqual([]);
			}
		}
		expect(connectFn).not.toHaveBeenCalled();
	} finally {
		await cloudRuntime.dispose();
	}
});
