// @vitest-environment jsdom
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { expect } from "vitest";
import { createGameGrantFixtureFx } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.grants.test/fixture";

it.effect(
	"keeps media-prefetched snapshot grants scoped to their account, project and active document",
	() =>
		Effect.gen(function* () {
			const alice = yield* createGameGrantFixtureFx("alice");
			const bob = yield* createGameGrantFixtureFx("bob");
			const root = "studio/projects/project-one/";
			for (const fixture of [
				alice,
				bob,
			]) {
				yield* fixture.files.writeFx(
					`${root}music/theme.ogg`,
					Uint8Array.of(1),
					"audio/ogg",
				);
				expect(fixture.objects.has(`${root}project.json`)).toBe(false);
				yield* fixture.files.writeFx(
					`${root}project.json`,
					Uint8Array.of(2, 3),
					"application/json",
				);
				expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			}
			expect(new URL(String(alice.dataFetchFn.mock.calls[1]?.[0])).pathname).toBe(
				`/user-files/alice/${root}project.json`,
			);
			expect(new URL(String(bob.dataFetchFn.mock.calls[1]?.[0])).pathname).toBe(
				`/user-files/bob/${root}project.json`,
			);
			yield* alice.files.writeFx(
				"studio/projects/project-two/project.json",
				Uint8Array.of(4),
				"application/json",
			);
			expect(alice.signingFetchFn).toHaveBeenCalledTimes(2);
			alice.retireFn();
			expect(
				(yield* Effect.result(
					alice.files.writeFx(
						`${root}project.json`,
						Uint8Array.of(5),
						"application/json",
					),
				))._tag,
			).toBe("Failure");
			expect(alice.dataFetchFn).toHaveBeenCalledTimes(3);
			yield* bob.files.writeFx(`${root}project.json`, Uint8Array.of(6), "application/json");
			expect(bob.signingFetchFn).toHaveBeenCalledTimes(1);
		}),
);

it.effect(
	"keeps signing batches at 64 and deduplicates the snapshot across a full media batch",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			const root = "studio/projects/project-one/";
			yield* fixture.files.writeFilesFx(
				Array.from(
					{
						length: 64,
					},
					(_, index) => ({
						path: `${root}artwork/art-${index}.avif`,
						bytes: Uint8Array.of(index),
						contentType: "image/avif",
					}),
				),
			);
			const batches = fixture.signingFetchFn.mock.calls.map(([, init]) =>
				JSON.parse(String(init?.body)),
			);
			expect(batches.map((batch) => (Array.isArray(batch) ? batch.length : 1))).toEqual([
				64,
				1,
			]);
			expect(batches[1]).toEqual({
				action: "write",
				path: `${root}project.json`,
				contentType: "application/json",
			});
			expect(fixture.dataFetchFn).toHaveBeenCalledTimes(64);
			yield* fixture.files.writeFx(
				`${root}project.json`,
				Uint8Array.of(1),
				"application/json",
			);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(2);
			expect(fixture.dataFetchFn).toHaveBeenCalledTimes(65);
		}),
);
