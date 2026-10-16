import { requestHandler, setResponseHeader } from "@tanstack/react-start/server";
import { afterAll, expect, it, vi } from "vitest";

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

import { Route } from "~/@routes/api/my/files";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";

afterAll(() => cloudRuntime.dispose());

/** Extract only the declared handler; the shared mock harness incorrectly merges parent headers. */
const readHandlerFn = (method: "GET" | "HEAD") => {
	const declared: unknown = Reflect.get(Route.options.server ?? {}, "handlers");
	if (typeof declared !== "function") throw new Error("Missing file handlers.");
	const handlers: unknown = declared({
		createHandlers: (value: unknown) => value,
	});
	if (typeof handlers !== "object" || handlers === null)
		throw new Error("Missing file handlers.");
	const selected: unknown = Reflect.get(handlers, method);
	if (typeof selected !== "object" || selected === null) throw new Error("Missing file handler.");
	const handlerFn: unknown = Reflect.get(selected, "handler");
	if (typeof handlerFn !== "function") throw new Error("Missing file handler.");
	return async (request: Request) => {
		const response: unknown = await handlerFn({
			request,
			context: {
				user: {
					id: "alice",
				},
			},
		});
		if (!(response instanceof Response)) throw new Error("Expected grant redirect.");
		return response;
	};
};

it.each([
	"GET",
	"HEAD",
] as const)(
	"protects the %s private grant response through Start's actual response finalization",
	async (method) => {
		const admittedHandlerFn = readHandlerFn(method);
		const renewal = "renewed=session; Path=/; HttpOnly; Secure";
		const handleFn = requestHandler((request) => {
			// Session and budget admission have separate public-boundary proofs. Here the
			// real Start event tests that renewal survives a non-ok handler-owned response.
			setResponseHeader("Cache-Control", "no-store");
			setResponseHeader("Referrer-Policy", "no-referrer");
			setResponseHeader("Set-Cookie", [
				renewal,
			]);
			return admittedHandlerFn(request);
		});
		const response = await handleFn(
			new Request(
				"https://app.example.test/api/my/files?path=editor/projects/a/artwork/hero.avif&user=bob",
				{
					method,
				},
			),
			{},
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
