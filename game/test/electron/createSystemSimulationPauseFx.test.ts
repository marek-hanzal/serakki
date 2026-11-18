import { EventEmitter } from "node:events";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { createSystemSimulationPauseFx } from "~electron/main/createSystemSimulationPauseFx";

it.each([
	[
		"resume",
		"unlock-screen",
	],
	[
		"unlock-screen",
		"resume",
	],
])(
	"keeps the union of native sleep and lock until %s then %s and releases listeners",
	async (first, second) => {
		const monitor = new EventEmitter();
		const changedFn = vi.fn();
		const pause = await Effect.runPromise(createSystemSimulationPauseFx(monitor, changedFn));
		expect(pause.readFn()).toEqual({
			revision: 0,
			paused: false,
		});
		monitor.emit("lock-screen");
		monitor.emit("suspend");
		monitor.emit("suspend");
		monitor.emit(first);
		expect(changedFn.mock.calls).toEqual([
			[
				{
					revision: 1,
					paused: true,
				},
			],
		]);
		monitor.emit(second);
		monitor.emit(second);
		expect(changedFn.mock.calls).toEqual([
			[
				{
					revision: 1,
					paused: true,
				},
			],
			[
				{
					revision: 2,
					paused: false,
				},
			],
		]);
		await Effect.runPromise(pause.closeFx);
		for (const event of [
			"suspend",
			"resume",
			"lock-screen",
			"unlock-screen",
		])
			expect(monitor.listenerCount(event)).toBe(0);
	},
);
