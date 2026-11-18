import { IdleBackendEvents } from "~test/support/IdleBackendEvents";
import "~test/application-backend/serverfn/mockStartServerFunctions";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { expect, vi } from "vitest";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createHttpGameDirectoryStorageFx } from "~/game-catalog/fx/createHttpGameDirectoryStorageFx";

const connectionFn = (fetchFn: typeof fetch): BackendConnection => ({
	baseUrl: "https://app.example.test/api",
	fetchFn,
	readyFx: Effect.void,
	localEvents: IdleBackendEvents,
	subscribeSessionReplacedFn: () => () => {},
});

it.effect("never replays native resource acquisition or a catalog mutation", () =>
	Effect.gen(function* () {
		const fetchFn = vi.fn<typeof fetch>(async () => {
			throw new Response(null, {
				status: 429,
			});
		});
		const connection = connectionFn(fetchFn);
		const native = yield* createHttpGameDirectoryStorageFx(connection);
		expect((yield* native.readFx("game").pipe(Effect.result))._tag).toBe("Failure");
		expect(fetchFn).toHaveBeenCalledTimes(1);
		expect((yield* native.removeFx("game").pipe(Effect.result))._tag).toBe("Failure");
		yield* TestClock.adjust(60_000);
		expect(fetchFn).toHaveBeenCalledTimes(2);
	}),
);
