import { Clock, Deferred, Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { vi } from "vitest";
import { createUserDataMediaAccessFx } from "~/user-data/fx/createUserDataMediaAccessFx";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";

const createFixtureFx = Effect.gen(function* () {
	const clock = yield* Clock.Clock;
	let closed = false;
	const fetchFn = vi.fn<typeof fetch>(
		async (): Promise<Response> =>
			Response.json({
				baseUrl: `https://private.example.test/lease-${fetchFn.mock.calls.length}/alice/studio/`,
				prefix: "/alice/studio/",
				expiresAt: Math.floor(clock.currentTimeMillisUnsafe() / 1000) + 3600,
			}),
	);
	const mediaFx = yield* createUserDataMediaAccessFx(
		{
			baseUrl: "https://api.example.test/api",
			fetchFn,
			readyFx: Effect.suspend(() =>
				closed ? Effect.fail(new Error("Document closed")) : Effect.void,
			),
			subscribeSessionReplacedFn: () => () => {},
		},
		"alice",
	);
	return {
		fetchFn,
		mediaFx,
		closeFn: () => {
			closed = true;
		},
	};
});

it.effect(
	"many versioned Studio sources acquire one account grant only at actual consumption",
	() =>
		Effect.gen(function* () {
			const { mediaFx, fetchFn } = yield* createFixtureFx;
			const paths = [
				"studio/projects/A%2F? Žába/artwork/a%2F?#.avif",
				"studio/projects/A%2F? Žába/music/theme.ogg",
				"studio/projects/second/sfx/click.ogg",
			];
			const media = yield* Effect.forEach(paths, (path) => mediaFx(path, '1:42:"etag"'));
			expect(fetchFn).not.toHaveBeenCalled();
			const urls = yield* Effect.forEach(
				media,
				(source) => useMediaUrlFx(source, Effect.succeed),
				{
					concurrency: "unbounded",
				},
			);
			expect(fetchFn).toHaveBeenCalledOnce();
			for (const [index, value] of urls.entries()) {
				const url = new URL(value);
				expect(url.origin).toBe("https://private.example.test");
				expect(decodeURIComponent(url.pathname.slice("/lease-1/alice/".length))).toBe(
					paths[index],
				);
				expect(url.hash).toBe("");
				expect(url.search).toBe("");
				expect(readMediaUrlKeyFn(media[index])).toBe(
					JSON.stringify([
						"alice",
						paths[index],
						'1:42:"etag"',
					]),
				);
			}
			const replacement = yield* mediaFx(paths[0], "new-version");
			expect(replacement).not.toEqual(media[0]);
			expect(yield* useMediaUrlFx(replacement, Effect.succeed)).toBe(urls[0]);
			expect(readMediaUrlKeyFn(replacement)).not.toBe(readMediaUrlKeyFn(media[0]));
			expect(fetchFn).toHaveBeenCalledOnce();
		}),
);

it.effect("a retired account document cannot consume even a warm grant", () =>
	Effect.gen(function* () {
		const fixture = yield* createFixtureFx;
		const media = yield* fixture.mediaFx("studio/projects/a/image/icon.avif", "v1");
		yield* useMediaUrlFx(media, Effect.succeed);
		fixture.closeFn();
		const consumeFn = vi.fn(Effect.succeed);
		expect((yield* useMediaUrlFx(media, consumeFn).pipe(Effect.result))._tag).toBe("Failure");
		expect(consumeFn).not.toHaveBeenCalled();
		expect(fixture.fetchFn).toHaveBeenCalledOnce();
	}),
);

it.effect("invalid account grants and interrupted acquisition never authorize a media read", () =>
	Effect.gen(function* () {
		const fixture = yield* createFixtureFx;
		const media = yield* fixture.mediaFx("studio/projects/a/image/icon.avif", "v1");
		fixture.fetchFn.mockResolvedValueOnce(
			Response.json({
				baseUrl: "https://private.example.test/lease/bob/",
				prefix: "/bob/",
				expiresAt: 3600,
			}),
		);
		const consumeFn = vi.fn(Effect.succeed);
		expect((yield* useMediaUrlFx(media, consumeFn).pipe(Effect.result))._tag).toBe("Failure");
		expect(consumeFn).not.toHaveBeenCalled();
		const started = yield* Deferred.make<void>();
		let signal: AbortSignal | null | undefined;
		fixture.fetchFn.mockImplementationOnce(async (_input, init) => {
			signal = init?.signal;
			await Effect.runPromise(Deferred.succeed(started, undefined));
			return new Promise<Response>(() => {});
		});
		const acquiring = yield* useMediaUrlFx(media, consumeFn).pipe(Effect.forkChild);
		yield* Deferred.await(started);
		yield* Fiber.interrupt(acquiring);
		expect(signal?.aborted).toBe(true);
		expect(consumeFn).not.toHaveBeenCalled();
		yield* useMediaUrlFx(media, consumeFn);
		expect(consumeFn).toHaveBeenCalledOnce();
		expect(fixture.fetchFn).toHaveBeenCalledTimes(3);
	}),
);

it.effect("renewal cannot change the account grant CDN origin", () =>
	Effect.gen(function* () {
		const fixture = yield* createFixtureFx;
		const media = yield* fixture.mediaFx("studio/projects/a/image/icon.avif", "v1");
		yield* useMediaUrlFx(media, Effect.succeed);
		yield* TestClock.adjust(3_600_001);
		fixture.fetchFn.mockResolvedValueOnce(
			Response.json({
				baseUrl: "https://other.example.test/lease/alice/",
				prefix: "/alice/studio/",
				expiresAt: 7200,
			}),
		);
		const consumeFn = vi.fn(Effect.succeed);
		expect((yield* useMediaUrlFx(media, consumeFn).pipe(Effect.result))._tag).toBe("Failure");
		expect(consumeFn).not.toHaveBeenCalled();
	}),
);
