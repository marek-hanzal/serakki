import { afterAll, expect, it, vi } from "vitest";

const { renewal } = vi.hoisted(() => ({
	renewal: "renewed=session; Path=/; HttpOnly; Secure",
}));

vi.mock("~/authentication/middleware/cloudAccountMiddleware", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("~/authentication/middleware/cloudAccountMiddleware")>();
	const { createMiddleware } = await import("@tanstack/react-start");
	const { setResponseHeader } = await import("@tanstack/react-start/server");
	return {
		...actual,
		// Session and budget admission have separate public-boundary proofs. Keep
		// native route dispatch and event finalization for this redirect regression.
		cloudUserRequestMiddleware: createMiddleware().server(({ next: nextFn }) => {
			setResponseHeader("Cache-Control", "no-store");
			setResponseHeader("Referrer-Policy", "no-referrer");
			setResponseHeader("Set-Cookie", [
				renewal,
			]);
			return nextFn({
				context: {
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

vi.mock("~/application-backend/layer/CloudLayer", async () => {
	const { ManagedRuntime, Layer } = await import("effect");
	const { S3Client } = await import("@aws-sdk/client-s3");
	const { createUserDataFileSignerFx } = await import(
		"~/user-data/fx/createUserDataFileSignerFx"
	);
	const { UserDataFileSigner } = await import("~/user-data/service/UserDataFileSigner");
	const client = new S3Client({
		endpoint: "https://storage.example.test",
		region: "de",
		forcePathStyle: true,
		credentials: {
			accessKeyId: "synthetic",
			secretAccessKey: "synthetic",
		},
	});
	return {
		cloudRuntime: ManagedRuntime.make(
			Layer.effect(
				UserDataFileSigner,
				createUserDataFileSignerFx({
					client,
					bucket: "users",
				}),
			),
		),
	};
});

import { cloudRuntime } from "~/application-backend/layer/CloudLayer";

afterAll(() => cloudRuntime.dispose());

it.each([
	{
		path: "files",
		method: "GET",
	},
	{
		path: "files",
		method: "HEAD",
	},
	{
		path: "stat",
		method: "GET",
	},
	{
		path: "stat",
		method: "HEAD",
	},
] as const)(
	"protects the $method /api/my/$path private grant through Start's response finalization",
	async ({ path, method }) => {
		vi.stubEnv("TSS_DEV_SERVER", "true");
		const { createStartHandler } = await import("@tanstack/react-start/server");
		const handleFn = createStartHandler(() => {
			throw new Error("A private file grant must not render the application.");
		});
		const response = await handleFn(
			new Request(
				`https://app.example.test/api/my/${path}?path=editor/projects/a/artwork/hero.avif&user=bob`,
				{
					method,
				},
			),
		);
		expect(response.status).toBe(307);
		expect(await response.text()).toBe("");
		expect(new URL(response.headers.get("Location") ?? "").pathname).toBe(
			"/users/alice/editor/projects/a/artwork/hero.avif",
		);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
		expect(response.headers.getSetCookie()).toEqual([
			renewal,
		]);
	},
);
