import { expect, it, vi } from "vitest";
import { createFixtureFn, origin, authBaseUrl, secret } from "../fx/createAuthMailFx.test/fixture";

it("admits a signed server webhook without browser Origin and rejects HEAD before redirecting a one-time link", async () => {
	const fixture = await createFixtureFn();
	vi.resetModules();
	for (const [name, value] of Object.entries({
		DATABASE_URL: "",
		SERAKKI_APP_ORIGIN: origin,
		NEON_AUTH_BASE_URL: authBaseUrl,
		SERAKKI_AUTH_SECRET: secret,
		SERAKKI_AUTH_MAIL_KEY: "restricted-synthetic-key",
		SERAKKI_AUTH_MAIL_SENDER: "auth@dev.serakki.test",
		SERAKKI_AUTH_MAIL_NAME: "Serakki Dev",
		SERAKKI_AUTH_MAIL_CALLBACK_ORIGINS: "[]",
		SERAKKI_CATALOG_STORAGE: "[]",
		TSS_DEV_SERVER: "true",
	}))
		vi.stubEnv(name, value);
	vi.stubGlobal("fetch", fixture.fetchFn);
	const [{ createStartHandler }, { cloudRuntime }] = await Promise.all([
		import("@tanstack/react-start/server"),
		import("~/application-backend/layer/CloudLayer"),
	]);
	const fetchFn = createStartHandler(() => {
		throw new Error("Auth mail protocol must not render HTML.");
	});
	try {
		const wrongMethod = await fetchFn(new Request(`${origin}/api/auth/email`));
		expect(wrongMethod.status).toBe(405);
		expect(fixture.fetchFn).not.toHaveBeenCalled();
		const accepted = await fetchFn(await fixture.requestFn());
		expect(accepted.status).toBe(204);
		expect(accepted.headers.getSetCookie()).toHaveLength(0);
		const link = new URL(
			String(fixture.accepted[0].body.text)
				.split("\n")
				.find((line) => line.startsWith("https://")) ?? "",
		);
		const calls = fixture.fetchFn.mock.calls.length;
		const head = await fetchFn(
			new Request(link, {
				method: "HEAD",
			}),
		);
		expect(head.status).toBe(405);
		expect(head.headers.get("allow")).toBe("GET");
		const opened = await fetchFn(new Request(link));
		expect(opened.status).toBe(302);
		expect(opened.headers.get("location")).toBe(fixture.event.event_data.link_url);
		expect(fixture.fetchFn.mock.calls).toHaveLength(calls);
	} finally {
		await cloudRuntime.dispose();
	}
});
