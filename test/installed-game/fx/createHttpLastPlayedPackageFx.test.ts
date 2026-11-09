import { IdleBackendEvents } from "~test/support/IdleBackendEvents";
import { createDataApiTestFn } from "~test/application-backend/serverfn/createDataApiTestFn";
import { Cause, Effect, Exit, Fiber } from "effect";
import { expect, it } from "vitest";
import { createHttpLastPlayedPackageFx } from "~/installed-game/fx/createHttpLastPlayedPackageFx";
import { LastPackageIdError } from "~/installed-game/error/LastPackageIdError";

it("settles an interrupted last-played write before a newer selection and retires a queued selection", async () => {
	let selected: string | null = null;
	const committed: string[] = [];
	const app = createDataApiTestFn({
		launcherPreferences: {
			readLastPackageIdFx: Effect.sync(() => selected),
			writeLastPackageIdFx: (packageId) =>
				Effect.sync(() => {
					selected = packageId;
					committed.push(packageId);
				}),
		},
	});
	const entered = Promise.withResolvers<void>();
	const release = Promise.withResolvers<void>();
	const responses: Promise<Response>[] = [];
	let requests = 0;
	const preferences = await Effect.runPromise(
		createHttpLastPlayedPackageFx({
			baseUrl: "http://localhost/api",
			readyFx: Effect.void,
			localEvents: IdleBackendEvents,
			subscribeSessionReplacedFn: () => () => {},
			fetchFn: (input, init) => {
				const request = new Request(input, init);
				const first = requests++ === 0;
				const response = (async () => {
					if (first) {
						entered.resolve();
						await release.promise;
					}
					return app.fetch(request);
				})();
				responses.push(response);
				return response;
			},
		}),
	);
	try {
		const first = Effect.runFork(preferences.writeFx("older"));
		await entered.promise;
		const interruption = Effect.runPromise(Fiber.interrupt(first));
		const next = Effect.runPromise(preferences.writeFx("newer"));
		const cancelled = Effect.runFork(preferences.writeFx("cancelled"));
		await Effect.runPromise(Fiber.interrupt(cancelled));
		await new Promise<void>((resolve) => setImmediate(resolve));
		release.resolve();
		await interruption;
		await next;
		await Promise.all(responses);
		expect(selected).toBe("newer");
		expect(committed).toEqual([
			"older",
			"newer",
		]);
		expect(requests).toBe(2);
	} finally {
		release.resolve();
		await Promise.all(responses);
		app.backend.clients.closeFn();
	}
});

it("preserves a last-played rejection alongside pending interruption and releases the next write", async () => {
	const failure = new Error("Last-played HTTP rejection.");
	const entered = Promise.withResolvers<void>();
	const release = Promise.withResolvers<void>();
	let requests = 0;
	const preferences = await Effect.runPromise(
		createHttpLastPlayedPackageFx({
			baseUrl: "http://localhost/api",
			readyFx: Effect.void,
			localEvents: IdleBackendEvents,
			subscribeSessionReplacedFn: () => () => {},
			fetchFn: async () => {
				if (requests++ === 0) {
					entered.resolve();
					await release.promise;
					throw failure;
				}
				return Response.json(null);
			},
		}),
	);
	try {
		const first = Effect.runFork(preferences.writeFx("failed"));
		await entered.promise;
		const interruption = Effect.runPromise(Fiber.interrupt(first));
		const next = Effect.runPromise(preferences.writeFx("newer"));
		release.resolve();
		await interruption;
		await next;
		const exit = await Effect.runPromise(Fiber.await(first));
		if (!Exit.isFailure(exit)) throw new Error("Failed write was accepted.");
		expect(Cause.hasInterrupts(exit.cause)).toBe(true);
		expect(Cause.hasFails(exit.cause)).toBe(true);
		const reason = exit.cause.reasons.find(Cause.isFailReason);
		expect(reason?.error).toBeInstanceOf(LastPackageIdError);
		expect(reason?.error).toMatchObject({
			operation: "write",
			cause: failure,
		});
		expect(requests).toBe(2);
	} finally {
		release.resolve();
	}
});
