import { Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createPreferencesFx } from "~/settings/fx/createPreferencesFx";
import { PlayerPreferencesSchema } from "~/settings/schema/PlayerPreferencesSchema";
import { createTestPreferencesFx } from "~test/support/fx/createTestPreferencesFx";
import { FixedPreferences } from "~test/support/FixedPreferences";
import { createGameEntryAcknowledgementFx } from "~/game-onboarding/fx/createGameEntryAcknowledgementFx";
import { createGameWorkerClientFixture } from "~test/game-presentation/support/createGameWorkerClientFixture";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

const saveReceipt: GameWorkerProtocolSchema.SaveReceipt = {
	coveredSequence: 1,
	status: "written",
	writeId: "write-1",
	slot: "current",
	savedAtUnixMs: 1,
};

it("keeps a newer explicit tutorial reset when an earlier Board acknowledgement crosses the Worker boundary", async () => {
	const scope = Effect.runSync(Scope.make());
	const host = await Effect.runPromise(
		createPreferencesFx({
			schema: PlayerPreferencesSchema,
			readFx: Effect.succeed(null),
			writeFx: () => Effect.void,
		}).pipe(Scope.provide(scope)),
	);
	const preferences = await Effect.runPromise(createTestPreferencesFx(host));
	const fixture = createGameWorkerClientFixture();
	const ack = Promise.withResolvers<{
		changed: boolean;
	}>();
	fixture.requestFn.mockReturnValueOnce(ack.promise).mockResolvedValueOnce(saveReceipt);
	fixture.publishStatusFn({
		...fixture.client.getStatusFn(),
		persistence: {
			...fixture.client.getStatusFn().persistence,
			enabled: true,
		},
	});
	const owner = await Effect.runPromise(
		createGameEntryAcknowledgementFx({
			game: fixture.client,
			preferences,
		}),
	);
	try {
		const first = Effect.runPromise(owner.acknowledgeFx);
		await vi.waitFor(() => expect(fixture.requestFn).toHaveBeenCalledTimes(1));
		await Effect.runPromise(
			preferences.updateFx({
				tutorialSeen: false,
			}),
		);
		ack.resolve({
			changed: true,
		});
		expect(await first).toBe(true);
		expect((await Effect.runPromise(host.readFx)).tutorialSeen).toBe(false);
		expect(fixture.requestFn.mock.calls.map(([request]) => request.op)).toEqual([
			"game.acknowledgeEntry",
			"save.flush",
		]);
		await Effect.runPromise(owner.acknowledgeFx);
		expect(fixture.requestFn).toHaveBeenCalledTimes(2);
	} finally {
		ack.resolve({
			changed: true,
		});
		await Effect.runPromise(owner.retireFx);
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});

it("retires admission and joins the accepted durable save after its Board waiter is interrupted", async () => {
	const scope = Effect.runSync(Scope.make());
	const host = await Effect.runPromise(
		createPreferencesFx({
			schema: PlayerPreferencesSchema,
			readFx: Effect.succeed(null),
			writeFx: () => Effect.void,
		}).pipe(Scope.provide(scope)),
	);
	const preferences = await Effect.runPromise(createTestPreferencesFx(host));
	const fixture = createGameWorkerClientFixture();
	const flush = Promise.withResolvers<GameWorkerProtocolSchema.SaveReceipt>();
	fixture.requestFn
		.mockResolvedValueOnce({
			changed: true,
		})
		.mockReturnValueOnce(flush.promise);
	fixture.publishStatusFn({
		...fixture.client.getStatusFn(),
		persistence: {
			...fixture.client.getStatusFn().persistence,
			enabled: true,
		},
	});
	const owner = await Effect.runPromise(
		createGameEntryAcknowledgementFx({
			game: fixture.client,
			preferences,
		}),
	);
	const controller = new AbortController();
	const caller = Effect.runPromiseExit(owner.acknowledgeFx, {
		signal: controller.signal,
	});
	try {
		await vi.waitFor(() => expect(fixture.requestFn).toHaveBeenCalledTimes(2));
		expect((await Effect.runPromise(host.readFx)).tutorialSeen).toBe(true);
		controller.abort();
		await caller;
		let retired = false;
		const retirement = Effect.runPromise(owner.retireFx).then(() => {
			retired = true;
		});
		expect(await Effect.runPromise(owner.acknowledgeFx)).toBe(false);
		await Promise.resolve();
		expect(retired).toBe(false);
		flush.resolve(saveReceipt);
		await retirement;
		expect(retired).toBe(true);
		expect(fixture.requestFn).toHaveBeenCalledTimes(2);
	} finally {
		flush.resolve(saveReceipt);
		await Effect.runPromise(owner.retireFx);
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});

it("does not write a preference or flush when the exact save was already acknowledged", async () => {
	const fixture = createGameWorkerClientFixture();
	fixture.requestFn.mockResolvedValueOnce({
		changed: false,
	});
	const acknowledgeTutorialIfUnchangedFx = vi.fn(() => Effect.void);
	const owner = await Effect.runPromise(
		createGameEntryAcknowledgementFx({
			game: fixture.client,
			preferences: {
				...FixedPreferences,
				acknowledgeTutorialIfUnchangedFx,
			},
		}),
	);
	expect(await Effect.runPromise(owner.acknowledgeFx)).toBe(false);
	expect(acknowledgeTutorialIfUnchangedFx).not.toHaveBeenCalled();
	expect(fixture.requestFn).toHaveBeenCalledTimes(1);
	await Effect.runPromise(owner.retireFx);
});
