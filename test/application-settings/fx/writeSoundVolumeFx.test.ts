import { IdleBackendEvents } from "~test/support/IdleBackendEvents";
import { Cause, Effect, Exit, Fiber, Option } from "effect";
import { describe, expect, it, vi } from "vitest";

import { createHttpSoundPreferencesFx } from "~/application-settings/fx/createHttpSoundPreferencesFx";
import type { SoundSettings } from "~/application-settings/type/SoundSettings";
import type { SoundChannelSchema } from "~/application-settings/schema/SoundChannelSchema";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { writeSoundVolumeFx } from "~/application-settings/fx/writeSoundVolumeFx";

vi.mock("~/application-backend/serverfn/preferencesSoundReadFn", () => ({
	preferencesSoundReadFn: async ({ fetch: fetchFn }: { readonly fetch: typeof fetch }) =>
		(await fetchFn("https://test.invalid/sound/read")).json(),
}));
vi.mock("~/application-backend/serverfn/preferencesSoundWriteFn", () => ({
	preferencesSoundWriteFn: async ({
		fetch: fetchFn,
		data,
	}: {
		readonly fetch: typeof fetch;
		readonly data: {
			readonly channel: SoundChannelSchema.Type;
			readonly volume: number;
		};
	}) => {
		await fetchFn("https://test.invalid/sound/write", {
			method: "POST",
			body: JSON.stringify(data),
		});
	},
}));

const createPreferencesFx = (
	getApiFn: () => {
		readFn: () => Promise<SoundSettings>;
		writeFn: (channel: SoundChannelSchema.Type, volume: number) => Promise<void>;
	},
) =>
	createHttpSoundPreferencesFx({
		baseUrl: "https://data.serakki.test/api",
		readyFx: Effect.void,
		localEvents: IdleBackendEvents,
		subscribeSessionReplacedFn: () => () => {},
		fetchFn: async (input, init) => {
			const request = new Request(input, init);
			const api = getApiFn();
			if (new URL(request.url).pathname.endsWith("/write")) {
				const { channel, volume } = await request.json();
				await api.writeFn(channel, volume);
				return Response.json(null);
			}
			return Response.json(await api.readFn());
		},
	});

describe("sound preference host admission", () => {
	it("resolves the HTTP endpoint lazily and holds an interrupted admitted write until settlement without blocking another host", async () => {
		let ready = false;
		let releaseFirstFn: () => void = () => undefined;
		const gate = new Promise<void>((resolve) => {
			releaseFirstFn = resolve;
		});
		const writeFn = vi
			.fn()
			.mockImplementationOnce(() => gate)
			.mockResolvedValue(undefined);
		const getApiFn = vi.fn(() => {
			if (!ready) throw new Error("The HTTP endpoint is not ready.");
			return {
				readFn: async () => ({
					master: 100,
					music: 100,
					sfx: 100,
				}),
				writeFn,
			};
		});
		const preferences = Effect.runSync(createPreferencesFx(getApiFn));
		expect(getApiFn).not.toHaveBeenCalled();
		ready = true;
		const first = Effect.runSync(
			Effect.forkDetach(
				writeSoundVolumeFx("master", 20).pipe(
					Effect.provideService(SoundPreferences, preferences),
				),
			),
		);
		await vi.waitFor(() => expect(writeFn).toHaveBeenCalledOnce());
		const interruption = Effect.runPromise(Fiber.interrupt(first));
		const second = Effect.runPromise(
			writeSoundVolumeFx("master", 80).pipe(
				Effect.provideService(SoundPreferences, preferences),
			),
		);
		const cancelledQueued = Effect.runSync(
			Effect.forkDetach(
				writeSoundVolumeFx("master", 60).pipe(
					Effect.provideService(SoundPreferences, preferences),
				),
			),
		);
		await Effect.runPromise(Fiber.interrupt(cancelledQueued));

		const otherWriteFn = vi.fn().mockResolvedValue(undefined);
		const otherHost = Effect.runSync(
			createPreferencesFx(() => ({
				readFn: async () => ({
					master: 0,
					music: 0,
					sfx: 0,
				}),
				writeFn: otherWriteFn,
			})),
		);
		await Effect.runPromise(
			writeSoundVolumeFx("music", 30).pipe(
				Effect.provideService(SoundPreferences, otherHost),
			),
		);
		expect(otherWriteFn).toHaveBeenCalledExactlyOnceWith("music", 30);
		expect(writeFn).toHaveBeenCalledOnce();
		releaseFirstFn();
		await interruption;
		await second;
		expect(writeFn.mock.calls).toEqual([
			[
				"master",
				20,
			],
			[
				"master",
				80,
			],
		]);
	});

	it("reports a failed admitted write and releases its permit for the next change", async () => {
		const failure = new Error("Sound HTTP transport failed.");
		const writeFn = vi.fn().mockRejectedValueOnce(failure).mockResolvedValue(undefined);
		const preferences = Effect.runSync(
			createPreferencesFx(() => ({
				readFn: async () => ({
					master: 100,
					music: 100,
					sfx: 100,
				}),
				writeFn,
			})),
		);
		const failed = Effect.runPromiseExit(
			writeSoundVolumeFx("master", 20).pipe(
				Effect.provideService(SoundPreferences, preferences),
			),
		);
		const next = Effect.runPromise(
			writeSoundVolumeFx("master", 80).pipe(
				Effect.provideService(SoundPreferences, preferences),
			),
		);
		const exit = await failed;
		if (Exit.isSuccess(exit)) throw new Error("Expected failed HTTP write.");
		expect(Cause.findErrorOption(exit.cause)).toEqual(Option.some(failure));
		await next;
		expect(writeFn.mock.calls).toEqual([
			[
				"master",
				20,
			],
			[
				"master",
				80,
			],
		]);
	});
});
