import { Deferred, Effect, Fiber } from "effect";
import { describe, expect, it, vi } from "vitest";
import { ItemFileSchema } from "~/game-config-source/schema/ItemFileSchema";
import { GameProjectManifestSchema } from "~/game-config-source/schema/GameProjectManifestSchema";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { createFixtureFn } from "./createRemoteProjectRepositoryFx.upsert.test/fixture";

describe("remote Item upsert persistence", () => {
	it("writes only the admitted Item and marker, preserving unrelated bytes without readback", async () => {
		const { storage, repository, project, root, itemPath, markerPath, props, writes } =
			await createFixtureFn();
		// Valid noncanonical formatting/default omissions must not turn an Item save into a tree rewrite.
		for (const [path, file] of storage.files) {
			if (!path.endsWith(".json") || path === itemPath || path === markerPath) continue;
			file.bytes = new TextEncoder().encode(
				JSON.stringify(JSON.parse(new TextDecoder().decode(file.bytes))),
			);
		}
		await Effect.runPromise(
			storage.fileSystem.writeFx(
				`${root}notes/note.json`,
				new TextEncoder().encode(
					JSON.stringify({
						content: "Keep exact source",
						createdAtMs: 1,
						updatedAtMs: 1,
					}),
				),
			),
		);
		const before = new Map(
			[
				...storage.files,
			].map(([path, file]) => [
				path,
				file.bytes.slice(),
			]),
		);
		const commit = await Effect.runPromise(repository.upsertItemFx(props));
		expect(writes).toEqual([
			itemPath,
			markerPath,
		]);
		expect(commit.previousRevision).toBe(project.revision);
		expect(commit.revision).toBeGreaterThan(project.revision);
		expect(commit.config.itemById.get("water")?.title).toBe("Updated Water");
		const itemBytes = storage.files.get(itemPath)?.bytes;
		const markerBytes = storage.files.get(markerPath)?.bytes;
		expect(
			ItemFileSchema.parse(JSON.parse(new TextDecoder().decode(itemBytes))).item.title,
		).toBe("Updated Water");
		expect(
			GameProjectManifestSchema.parse(JSON.parse(new TextDecoder().decode(markerBytes)))
				.revision,
		).toBe(commit.revision);
		expect([
			...storage.files.keys(),
		]).toEqual([
			...before.keys(),
		]);
		for (const [path, bytes] of before) {
			if (path !== itemPath && path !== markerPath)
				expect(storage.files.get(path)?.bytes).toEqual(bytes);
		}
	});

	it("waits for the Item ACK before starting the marker and for both ACKs before publishing", async () => {
		const { storage, repository, itemPath, markerPath, props, writes } =
			await createFixtureFn();
		const itemStarted = Effect.runSync(Deferred.make<void>());
		const markerStarted = Effect.runSync(Deferred.make<void>());
		const itemAck = Effect.runSync(Deferred.make<void>());
		const markerAck = Effect.runSync(Deferred.make<void>());
		const originalWriteFx = storage.fileSystem.writeFx;
		vi.spyOn(storage.fileSystem, "writeFx").mockImplementation((path, bytes, contentType) =>
			Effect.gen(function* () {
				yield* Deferred.succeed(path === itemPath ? itemStarted : markerStarted, undefined);
				yield* Deferred.await(path === itemPath ? itemAck : markerAck);
				yield* originalWriteFx(path, bytes, contentType);
			}),
		);
		const writing = Effect.runFork(repository.upsertItemFx(props));
		try {
			await Effect.runPromise(Deferred.await(itemStarted));
			expect(writes).toEqual([
				itemPath,
			]);
			expect(writing.pollUnsafe()).toBeUndefined();
			Effect.runSync(Deferred.succeed(itemAck, undefined));
			await Effect.runPromise(Deferred.await(markerStarted));
			expect(writes).toEqual([
				itemPath,
				markerPath,
			]);
			expect(writing.pollUnsafe()).toBeUndefined();
			Effect.runSync(Deferred.succeed(markerAck, undefined));
			expect(
				(await Effect.runPromise(Fiber.join(writing))).config.itemById.get("water")?.title,
			).toBe("Updated Water");
		} finally {
			Effect.runSync(Deferred.succeed(itemAck, undefined));
			Effect.runSync(Deferred.succeed(markerAck, undefined));
			await Effect.runPromise(Fiber.await(writing));
		}
	});

	it.each([
		"item",
		"marker",
	] as const)("propagates a rejected %s PUT without publishing or retrying", async (rejected) => {
		const { storage, repository, itemPath, markerPath, props, writes } =
			await createFixtureFn();
		const beforeItem = storage.files.get(itemPath)?.bytes.slice();
		const beforeMarker = storage.files.get(markerPath)?.bytes.slice();
		storage.rejected.add(rejected === "item" ? itemPath : markerPath);
		await expect(Effect.runPromise(repository.upsertItemFx(props))).rejects.toMatchObject({
			_tag: "EditorProjectRepositoryError",
			operation: "upsert-item",
			cause: new Error(`Upload rejected: ${rejected === "item" ? itemPath : markerPath}`),
		});
		expect(writes).toEqual(
			rejected === "item"
				? [
						itemPath,
					]
				: [
						itemPath,
						markerPath,
					],
		);
		expect(storage.files.get(markerPath)?.bytes).toEqual(beforeMarker);
		if (rejected === "item") expect(storage.files.get(itemPath)?.bytes).toEqual(beforeItem);
		else expect(storage.files.get(itemPath)?.bytes).not.toEqual(beforeItem);
	});

	it.each([
		"revision",
		"reference",
		"filename",
	] as const)("rejects a bad %s before any PUT", async (invalid) => {
		const { storage, repository, root, props, writes } = await createFixtureFn();
		if (invalid === "filename") {
			for (const extension of [
				"json",
				"avif",
			]) {
				const bytes = storage.files.get(`${root}image/hero.${extension}`)?.bytes;
				if (bytes === undefined) throw new Error("Missing resource fixture.");
				await Effect.runPromise(
					storage.fileSystem.writeFx(`${root}image/Hero.${extension}`, bytes),
				);
			}
		}
		const rejected = {
			...props,
			expectedRevision:
				invalid === "revision" ? props.expectedRevision - 1 : props.expectedRevision,
			item: {
				...props.item,
				music: invalid === "reference" ? "missing" : undefined,
			},
		};
		await expect(Effect.runPromise(repository.upsertItemFx(rejected))).rejects.toMatchObject({
			_tag: "EditorProjectRepositoryError",
			operation: "upsert-item",
		});
		expect(writes).toEqual([]);
	});

	it("adds an Item at its portable encoded path without rewriting existing Items", async () => {
		const { storage, repository, root, itemPath, markerPath, props, writes } =
			await createFixtureFn();
		const before = storage.files.get(itemPath)?.bytes.slice();
		const uid = "New / water";
		const commit = await Effect.runPromise(
			repository.upsertItemFx({
				...props,
				item: {
					...props.item,
					uid,
				},
			}),
		);
		expect(writes).toEqual([
			`${root}items/${encodeGameProjectFileStemFn(uid)}.json`,
			markerPath,
		]);
		expect(commit.config.itemById.has(uid)).toBe(true);
		expect(storage.files.get(itemPath)?.bytes).toEqual(before);
	});

	it("skips an unchanged Item PUT while confirming the new marker without readback", async () => {
		const { repository, item, props, markerPath, writes } = await createFixtureFn();
		const commit = await Effect.runPromise(
			repository.upsertItemFx({
				...props,
				item,
			}),
		);
		expect(writes).toEqual([
			markerPath,
		]);
		expect(commit.revision).toBeGreaterThan(commit.previousRevision);
	});
});
