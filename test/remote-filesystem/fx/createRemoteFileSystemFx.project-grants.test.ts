// @vitest-environment jsdom
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { it } from "@effect/vitest";
import { expect } from "vitest";

import { createRemoteFileSystemFx } from "~/remote-filesystem/fx/createRemoteFileSystemFx";
import { createGameGrantFixtureFx } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.grants.test/fixture";

const path = "editor/projects/project-one/project.json";
const json = "application/json";

it.effect(
	"uses the common save grant pipeline for changing snapshot sizes and renews before server expiry",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			for (const revision of [
				1,
				20,
				300,
			]) {
				const bytes = new TextEncoder().encode(
					JSON.stringify({
						revision,
					}),
				);
				yield* fixture.files.writeFx(path, bytes, json);
				expect(Array.from(fixture.objects.get(path)?.bytes ?? [])).toEqual(
					Array.from(bytes),
				);
			}
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			expect(fixture.dataFetchFn).toHaveBeenCalledTimes(3);
			expect(JSON.parse(String(fixture.signingFetchFn.mock.calls[0]?.[1]?.body))).toEqual({
				action: "write",
				path,
				contentType: json,
			});
			const originalUrl = String(fixture.dataFetchFn.mock.calls[0]?.[0]);
			expect(new URL(originalUrl).searchParams.get("X-Amz-Expires")).toBe("3600");
			yield* TestClock.adjust(3_479_000);
			yield* fixture.files.writeFilesFx([
				{
					path,
					bytes: new TextEncoder().encode('{"revision":4000}'),
					contentType: json,
				},
			]);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			expect(String(fixture.dataFetchFn.mock.calls.at(-1)?.[0])).toBe(originalUrl);
			yield* TestClock.adjust(2_000);
			yield* fixture.files.writeFx(path, new TextEncoder().encode('{"revision":5}'), json);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(2);
			expect(String(fixture.dataFetchFn.mock.calls.at(-1)?.[0])).not.toBe(originalUrl);
		}),
);

it.effect(
	"keeps media size-bound, listing grants uncached and snapshot Content-Type separate",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			yield* fixture.files.writeFx(path, Uint8Array.of(1), json);
			yield* fixture.files.writeFx(path, Uint8Array.of(2, 3), "text/plain");
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(2);
			for (const bytes of [
				Uint8Array.of(1),
				Uint8Array.of(2, 3),
			])
				yield* fixture.files.writeFx(
					"editor/projects/project-one/image/hero.avif",
					bytes,
					"image/avif",
				);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(4);
			const mediaRequest = JSON.parse(
				String(fixture.signingFetchFn.mock.calls.at(-1)?.[1]?.body),
			);
			expect(mediaRequest).toMatchObject({
				size: 2,
				contentType: "image/avif",
			});
			for (let count = 0; count < 2; count += 1)
				yield* fixture.files.listFx("editor/projects/project-one/");
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(6);
			expect(
				fixture.dataFetchFn.mock.calls
					.slice(2)
					.every(
						([url]) => new URL(String(url)).searchParams.get("X-Amz-Expires") === "300",
					),
			).toBe(true);
		}),
);

it.effect("does not carry snapshot grants between accounts or document lifetimes", () =>
	Effect.gen(function* () {
		const alice = yield* createGameGrantFixtureFx("alice");
		const bob = yield* createGameGrantFixtureFx("bob");
		yield* alice.files.writeFx(path, Uint8Array.of(1), json);
		yield* bob.files.writeFx(path, Uint8Array.of(2), json);
		expect(alice.signingFetchFn).toHaveBeenCalledTimes(1);
		expect(bob.signingFetchFn).toHaveBeenCalledTimes(1);
		const aliceUrl = String(alice.dataFetchFn.mock.calls[0]?.[0]);
		const bobUrl = String(bob.dataFetchFn.mock.calls[0]?.[0]);
		expect(new URL(aliceUrl).pathname).toBe(`/user-files/alice/${path}`);
		expect(new URL(bobUrl).pathname).toBe(`/user-files/bob/${path}`);
		expect(bobUrl).not.toBe(aliceUrl);
		const successor = yield* createRemoteFileSystemFx(alice.connection, alice.dataFetchFn);
		yield* successor.writeFx(path, Uint8Array.of(3), json);
		expect(alice.signingFetchFn).toHaveBeenCalledTimes(2);
		alice.retireFn();
		expect((yield* Effect.result(alice.files.writeFx(path, Uint8Array.of(4), json)))._tag).toBe(
			"Failure",
		);
		expect(alice.dataFetchFn).toHaveBeenCalledTimes(2);
		yield* bob.files.writeFx(path, Uint8Array.of(5), json);
		expect(bob.signingFetchFn).toHaveBeenCalledTimes(1);
	}),
);
