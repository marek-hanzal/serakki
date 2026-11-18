// @vitest-environment jsdom
import { Deferred, Effect } from "effect";
import { afterAll, expect, it } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { createDocumentBridgeFixtureFn } from "./createClientStudioMcpRequestBridgeFx.lifecycle.test/createDocumentBridgeFixtureFn";

afterAll(() => RendererAtomRegistry.dispose());

it.each([
	"success",
	"failure",
] as const)(
	"joins an admitted masked Refresh before document retirement after disk %s",
	async (outcome) => {
		const {
			events,
			disk,
			reading,
			aborting,
			responses,
			requestFn,
			respondRequestFn,
			retireFx,
			disposeFn,
		} = await createDocumentBridgeFixtureFn(outcome);
		let retirement: Promise<void> | undefined;
		try {
			requestFn({
				id: "refresh",
				kind: "refresh",
				projectId: "project",
			});
			await Effect.runPromise(Deferred.await(reading));
			retirement = Effect.runPromise(retireFx).then(() => {
				events.push("retired");
			});
			await Effect.runPromise(Deferred.await(aborting));
			// Flush the close already running in this turn; disk completion remains explicitly gated.
			await Promise.resolve();
			expect(events).toEqual([
				"board-release",
				"unsubscribe",
			]);
			expect(respondRequestFn).not.toHaveBeenCalled();
			requestFn({
				id: "late",
				kind: "refresh",
				projectId: "project",
			});
			Effect.runSync(Deferred.succeed(disk, undefined));
			await retirement;
			await Effect.runPromise(Deferred.await(responses));
			expect(events).toEqual(
				outcome === "success"
					? [
							"board-release",
							"unsubscribe",
							"board-sync",
							"response",
							"board-release",
							"retired",
						]
					: [
							"board-release",
							"unsubscribe",
							"response",
							"board-release",
							"retired",
						],
			);
			expect(respondRequestFn).toHaveBeenCalledExactlyOnceWith(
				expect.objectContaining({
					id: "refresh",
				}),
			);
		} finally {
			Effect.runSync(Deferred.succeed(disk, undefined));
			await retirement;
			await disposeFn();
		}
	},
);
