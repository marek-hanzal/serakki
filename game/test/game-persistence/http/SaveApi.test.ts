import { IdleBackendEvents } from "~test/support/IdleBackendEvents";
import { createDataApiTestFn } from "~test/application-backend/serverfn/createDataApiTestFn";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createHttpGameSaveStorageFx } from "~/game-persistence/fx/createHttpGameSaveStorageFx";
import { createFilesystemGameSaveFilesFx } from "~/game-persistence/fx/createFilesystemGameSaveFilesFx";
let root = "";
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-save-http-"));
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});
it("round-trips opaque save bytes and exact game identities without conflating missing and empty slots", async () => {
	const saves = await Effect.runPromise(
		createFilesystemGameSaveFilesFx({
			root,
		}).pipe(Effect.provide(NodeServices.layer)),
	);
	const app = createDataApiTestFn({
		saves: saves,
	});
	const storage = await Effect.runPromise(
		createHttpGameSaveStorageFx({
			baseUrl: "http://localhost/api",
			readyFx: Effect.void,
			localEvents: IdleBackendEvents,
			subscribeSessionReplacedFn: () => () => {},
			fetchFn: (input, init) => Promise.resolve(app.fetch(new Request(input, init))),
		}),
	);
	const key = {
		packageId: "game:\udc00",
	};
	const replacementKey = {
		packageId: "game:\ufffd",
	};
	expect(await Effect.runPromise(storage.readFx(key))).toBeNull();
	const bytes = new Uint8Array([
		0,
		255,
		10,
		13,
		128,
	]);
	await Effect.runPromise(storage.writeFx(key, bytes, "manual"));
	expect(await Effect.runPromise(storage.readFx(key, "manual"))).toEqual(bytes);
	expect(await Effect.runPromise(storage.readFx(replacementKey, "manual"))).toBeNull();
	expect(
		(await Effect.runPromise(storage.listFx(key))).find(({ slot }) => slot === "manual")
			?.savedAt,
	).toBeTypeOf("number");
	await Effect.runPromise(storage.restoreFx(key, new Uint8Array()));
	expect(await Effect.runPromise(storage.readFx(key))).toEqual(new Uint8Array());
	await Effect.runPromise(storage.clearFx(key));
	expect(await Effect.runPromise(storage.readFx(key, "manual"))).toBeNull();
});

it("retires departed read and list requests before the next save acquires backend admission", async () => {
	const native = await Effect.runPromise(
		createFilesystemGameSaveFilesFx({
			root,
		}).pipe(Effect.provide(NodeServices.layer)),
	);
	for (const operation of [
		"read",
		"list",
	] as const) {
		const entered = Effect.runSync(Deferred.make<void>());
		const stopped = Effect.runSync(Deferred.make<void>());
		const pendingFx = Deferred.succeed(entered, undefined).pipe(
			Effect.andThen(Effect.never),
			Effect.ensuring(Deferred.succeed(stopped, undefined)),
		);
		const app = createDataApiTestFn({
			saves: {
				...native,
				readFx: () => pendingFx,
				listFx: () => pendingFx,
			},
		});
		const cleanup = new AbortController();
		const requests: Request[] = [];
		const responses: Promise<Response>[] = [];
		const storage = await Effect.runPromise(
			createHttpGameSaveStorageFx({
				baseUrl: "http://localhost/api",
				readyFx: Effect.void,
				localEvents: IdleBackendEvents,
				subscribeSessionReplacedFn: () => () => {},
				fetchFn: (input, init) => {
					const request = new Request(input, init);
					requests.push(request);
					const response = Promise.resolve(
						app.fetch(
							new Request(request, {
								signal: AbortSignal.any([
									request.signal,
									cleanup.signal,
								]),
							}),
						),
					);
					responses.push(response);
					return response;
				},
			}),
		);
		try {
			const key = {
				packageId: operation,
			};
			const departedFx: Effect.Effect<unknown, unknown> =
				operation === "read" ? storage.readFx(key) : storage.listFx(key);
			const caller = Effect.runFork(departedFx);
			await Effect.runPromise(Deferred.await(entered));
			await Effect.runPromise(Fiber.interrupt(caller));
			const exit = await Effect.runPromise(Fiber.await(caller));
			expect(Exit.isFailure(exit) && Cause.hasInterrupts(exit.cause)).toBe(true);
			expect(requests).toHaveLength(1);
			expect(requests[0].signal.aborted).toBe(true);
			await Effect.runPromise(Deferred.await(stopped));
			await Effect.runPromise(storage.writeFx(key, Uint8Array.of(7), "manual"));
			expect(await Effect.runPromise(native.readFx(key, "manual"))).toEqual(Uint8Array.of(7));
		} finally {
			cleanup.abort();
			await Promise.all(responses);
			app.backend.clients.closeFn();
		}
	}
});
