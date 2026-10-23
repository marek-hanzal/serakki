import { Pool } from "pg";
import { Effect } from "effect";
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
	const { createCloudHostFx } = await import("~/application-backend/fx/createCloudHostFx");
	const host = Effect.runSync(createCloudHostFx);
	vi.doMock("~/application-backend/fx/createCloudHostFx", () => ({
		createCloudHostFx: Effect.succeed(host),
	}));
	const { default: app } = await import("~/server");
	try {
		const response = await app.fetch(
			new Request("https://dev.serakki.test/api/auth/sign-in/email-otp", {
				method: "POST",
			}),
			{
				context: undefined,
			},
		);
		expect(response.status).toBe(404);
		expect(response.headers.getSetCookie()).toEqual([]);

		expect(connectFn).not.toHaveBeenCalled();
	} finally {
		await host.disposeFn();
	}
});
