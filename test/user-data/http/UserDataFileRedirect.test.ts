import { expect, it, onTestFinished, vi } from "vitest";
import { ManagedRuntime } from "effect";
import type { CloudHost } from "~/application-backend/type/CloudHost";

const { renewal } = vi.hoisted(() => ({
	renewal: "renewed=session; Path=/; HttpOnly; Secure",
}));

vi.mock("~/authentication/middleware/cloudUserRequestMiddleware", async (importOriginal) => {
	const actual =
		await importOriginal<
			typeof import("~/authentication/middleware/cloudUserRequestMiddleware")
		>();
	const { createMiddleware } = await import("@tanstack/react-start");
	const { setResponseHeader } = await import("@tanstack/react-start/server");
	return {
		...actual,
		cloudUserRequestMiddleware: createMiddleware().server(({ context, next: nextFn }) => {
			const host = context?.serverHost;
			if (host?.type !== "cloud") throw new Error("Missing test cloud host.");
			setResponseHeader("Cache-Control", "no-store");
			setResponseHeader("Referrer-Policy", "no-referrer");
			setResponseHeader("Set-Cookie", [
				renewal,
			]);
			return nextFn({
				context: {
					cloudHost: host.cloudHost,
					user: {
						id: "alice",
					},
				},
			});
		}),
	};
});

vi.mock("~/user-data/fx/requireUserFileEntitlementsFx", async () => {
	const { Effect } = await import("effect");
	return {
		requireUserFileEntitlementsFx: () => Effect.void,
	};
});

// Native Start receives a built route graph in production; compile the source graph before request assertions.
vi.stubEnv("TSS_DEV_SERVER", "true");
await import("~/router");

it.each([
	{
		path: "files",
		method: "GET",
	},
	{
		path: "stat",
		method: "GET",
	},
] as const)(
	"protects the $method /api/my/$path private grant through Start's response finalization",
	async ({ path, method }) => {
		vi.stubEnv("TSS_DEV_SERVER", "true");
		vi.stubEnv("DATABASE_URL", "");
		vi.stubEnv("SERAKKI_AUTH_ORIGINS", "[]");
		vi.stubEnv("SERAKKI_CATALOG_STORAGE", "[]");
		vi.stubEnv(
			"SERAKKI_USER_DATA_STORAGE",
			JSON.stringify({
				endpoint: "https://storage.example.test",
				region: "de",
				bucket: "users",
				accessKeyId: "synthetic",
				secretAccessKey: "synthetic",
			}),
		);
		const { CloudLayer } = await import("~/application-backend/layer/CloudLayer");
		const runtime = ManagedRuntime.make(CloudLayer);
		onTestFinished(() => runtime.dispose());
		const cloudHost: CloudHost = {
			runPromiseFn: runtime.runPromise,
		};
		const { createStartHandler } = await import("@tanstack/react-start/server");
		const handleFn = createStartHandler(() => {
			throw new Error("A private file grant must not render the application.");
		});
		const response = await handleFn(
			new Request(
				`https://app.example.test/api/my/${path}?path=studio/projects/a/artwork/hero.avif&user=bob`,
				{
					method,
				},
			),
			{
				context: {
					serverHost: {
						type: "cloud",
						cloudHost,
					},
				},
			},
		);
		expect(response.status).toBe(307);
		expect(await response.text()).toBe("");
		expect(new URL(response.headers.get("Location") ?? "").pathname).toBe(
			"/users/alice/studio/projects/a/artwork/hero.avif",
		);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
		expect(response.headers.getSetCookie()).toEqual([
			renewal,
		]);
	},
);
