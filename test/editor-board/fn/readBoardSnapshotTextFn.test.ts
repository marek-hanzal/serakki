import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";

import { readBoardSnapshotTextFn } from "~/editor-board/fn/readBoardSnapshotTextFn";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { startFx } from "~/game-start/fx/startFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";

describe("readBoardSnapshotTextFn", () => {
	it.effect("renders every row above the authored-template 10000-cell text limit", () =>
		Effect.gen(function* () {
			const config = {
				...editorTestConfig,
				meta: {
					...editorTestConfig.meta,
					board: {
						width: 101,
						height: 100,
					},
				},
				start: {
					currentSpace: 1,
					spaces: [],
				},
			};
			const session = yield* createGameSessionFx({
				config: prepareGameConfigFn(config),
				startPaused: true,
			});
			yield* session.runFx(startFx());
			const text = readBoardSnapshotTextFn({
				config: prepareGameConfigFn(config),
				runtime: session.getSnapshotFn(),
				space: 1,
			});
			expect(text).toContain("Board: 101 × 100");
			expect(text).toContain("99  ");
			expect(text).not.toContain("omitted");
			yield* session.disposeWithoutSaveFx;
		}),
	);

	it.effect(
		"distinguishes unknown, authored inactive, and active Spaces with a readable map",
		() =>
			Effect.gen(function* () {
				const config = GameConfigSchema.parse({
					...editorTestConfig,
					items: {
						...editorTestConfig.items,
						water: {
							...editorTestConfig.items.water,
							merge: [
								{
									action: "space",
									space: 2,
									effect: "keep",
								},
							],
						},
					},
				});
				const session = yield* createGameSessionFx({
					config: prepareGameConfigFn(config),
					startPaused: true,
				});
				yield* session.runFx(startFx());
				const runtime = session.getSnapshotFn();
				expect(
					readBoardSnapshotTextFn({
						config: prepareGameConfigFn(config),
						runtime,
						space: 2,
					}),
				).toBe(
					"Space 2 is defined in the project but has not been created in this Board runtime.",
				);
				expect(
					readBoardSnapshotTextFn({
						config: prepareGameConfigFn(config),
						runtime,
						space: 9,
					}),
				).toBe("Space 9 does not exist in the project or this Board runtime.");
				const active = readBoardSnapshotTextFn({
					config: prepareGameConfigFn(config),
					runtime,
					space: 0,
				});
				expect(active).toContain("Space: 0 (active, current)");
				expect(active).toContain("Column headers are x, row headers are y");
				expect(active).toContain("Legend: . = empty and free.");
				expect(active).toContain("A = Water [item template:water; live instance:");
				expect(active).toContain("at (x=0, y=0); item on Board");
				yield* session.disposeWithoutSaveFx;
			}),
	);
});
