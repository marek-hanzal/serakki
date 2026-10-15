import { createServer } from "node:http";
import { once } from "node:events";
import { Deferred, Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { vi } from "vitest";
import { createS3ProjectResourceStorageFx } from "~/project-authoring/fx/createS3ProjectResourceStorageFx";

it("aborts the actual S3 upload when its calling Effect is interrupted", async () => {
	const started = Effect.runSync(Deferred.make<void>());
	const closedFn = vi.fn();
	const server = createServer((request, response) => {
		request.resume();
		response.once("close", closedFn);
		Effect.runSync(Deferred.succeed(started, undefined));
	});
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	const address = server.address();
	if (address === null || typeof address === "string") throw new Error("Missing S3 port.");
	const storage = await Effect.runPromise(
		createS3ProjectResourceStorageFx({
			endpoint: `http://127.0.0.1:${address.port}`,
			region: "de",
			bucket: "bucket",
			accessKeyId: "fixture",
			secretAccessKey: "fixture",
		}),
	);
	const upload = Effect.runFork(
		storage.publishFx({
			uid: "cover",
			type: "image",
			bytes: new Uint8Array([
				1,
				2,
				3,
			]),
		}),
	);
	try {
		await Effect.runPromise(Deferred.await(started));
		await Effect.runPromise(Fiber.interrupt(upload));
		await vi.waitFor(() => expect(closedFn).toHaveBeenCalledOnce());
	} finally {
		await Effect.runPromise(Fiber.interrupt(upload));
		server.closeAllConnections();
		await new Promise<void>((resolveFn, rejectFn) =>
			server.close((error) => (error ? rejectFn(error) : resolveFn())),
		);
	}
});

it.effect(
	"signs private resource delivery against the injected clock while preserving external URLs",
	() =>
		Effect.gen(function* () {
			yield* TestClock.setTime(new Date("2040-02-03T04:05:06.000Z").getTime());
			const storage = yield* createS3ProjectResourceStorageFx({
				endpoint: "https://storage.example.test",
				region: "de",
				bucket: "bucket",
				accessKeyId: "fixture",
				secretAccessKey: "fixture",
			});
			const signed = new URL(yield* storage.resolveUrlFx("s3:generated/resource.avif"));
			expect(signed.searchParams.get("X-Amz-Date")).toBe("20400203T040506Z");
			const external = "https://cdn.example.test/resource.avif?version=exact#cover";
			expect(yield* storage.resolveUrlFx(external)).toBe(external);
		}),
);
