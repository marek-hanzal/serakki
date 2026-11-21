import { Skb3 } from "~/engine-worker/constant/Skb3";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Effect } from "effect";
import { EngineImage } from "~/engine-worker/service/EngineImage";
import type { EngineBinding } from "~/engine-worker/type/EngineBinding";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import { validatePreparedGameConfigFx } from "~/game-config-validation/fx/validatePreparedGameConfigFx";
import { prepareGameSourceProvenanceFn } from "~/game-config-diagnostic/fn/prepareGameSourceProvenanceFn";
import { EngineBenchmarkInputSchema } from "~benchmark/schema/EngineBenchmarkInputSchema";
import { PreparedEngineBenchmarkSchema } from "~benchmark/schema/PreparedEngineBenchmarkSchema";
import { EngineBenchmarkUids } from "~benchmark/constant/EngineBenchmarkUids";
import { readEngineBenchmarkGameplayFn } from "~benchmark/fn/readEngineBenchmarkGameplayFn";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

/** Setup uses ordinary closed C++ commands; no arbitrary state callback or JS simulation exists. */
export const prepareEngineBenchmarkFx = (
	input: EngineBenchmarkInputSchema.Type,
	binding: EngineBinding,
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const config = prepareGameConfigFn(input.config);
			const diagnostics = yield* validatePreparedGameConfigFx({
				config,
				provenance: prepareGameSourceProvenanceFn({
					items: {},
				}),
			}).pipe(
				Effect.provideService(EngineImage, {
					loadFx: Effect.succeed(binding),
				}),
			);
			assert.equal(
				diagnostics.filter((row) => row.severity === "error").length,
				0,
				JSON.stringify(diagnostics),
			);
			const engine = yield* Effect.acquireRelease(
				Effect.sync(() =>
					binding.createFn(
						binding.encodeFn({
							config: readCoreGameConfigFn(config),
							preferences: {
								simpleMode: false,
								cheats: false,
							},
							initial: {
								kind: "new",
								random: [
									1,
									2,
									3,
									4,
								],
							},
						}),
					),
				),
				(engine) => Effect.sync(() => engine.free()),
			);
			const executeFx = (operation: unknown) =>
				Effect.sync(() => {
					const raw = binding.decodeFn(engine.command(binding.encodeFn(operation)));
					const reply = NativeCommandReplySchema.parse(raw);
					assert.deepEqual(reply, raw, "Setup reply reader repaired data");
					assert.equal(reply.outcome.kind, "ok", "Finite C++ setup command failed");
				});
			const checkpointFx = Effect.sync(() => {
				const raw = binding.decodeFn(engine.snapshot());
				const checkpoint = CheckpointSchema.parse(raw);
				assert.deepEqual(checkpoint, raw, "Setup checkpoint reader repaired data");
				return checkpoint;
			});
			yield* executeFx({
				op: Skb3.Command["game.start"],
				payload: {},
			});
			if (!input.ultra) {
				const started = yield* checkpointFx;
				for (const item of started.state.items) {
					const productionUid = config.itemById.get(item.itemUid)?.production?.lines[0]?.uid;
					if (productionUid !== undefined)
						yield* executeFx({
							op: Skb3.Command["production.start"],
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: item.id,
								productionUid,
							},
						});
				}
			}
			const checkpoint = yield* checkpointFx,
				state = checkpoint.state;
			const integrity = binding.decodeFn(engine.inspectWorld());
			assert.ok(typeof integrity === "object" && integrity !== null);
			assert.equal(Object.getOwnPropertyDescriptor(integrity, "worldIntegrity")?.value, true);
			assert.deepEqual(yield* checkpointFx, checkpoint, "Setup inspector changed the checkpoint");
			const hubs = new Set(
				state.spaces
					.filter(
						(row) =>
							row.ownerId === 0 &&
							input.hubUids.includes(row.creatingDef) &&
							row.id !== state.currentSpace,
					)
					.map((row) => row.id),
			);
			if (input.gameplay === undefined && !input.ultra)
				assert.equal(
					input.config.items[EngineBenchmarkUids.items.lifetime_0].interval?.[0].intervalMs,
					7 * SimulationStepMs,
				);
			const population =
				input.gameplay === undefined
					? undefined
					: readEngineBenchmarkGameplayFn({
							state,
							spaces: config.spaces,
							itemById: config.itemById,
							requested: input.gameplay,
						});
			if (population) assert.deepEqual(population.diagnostics, []);
			const geometry: Record<string, number> = {};
			for (const space of config.spaces) {
				const key = space.width + "×" + space.height;
				geometry[key] = (geometry[key] ?? 0) + 1;
			}
			const current = config.spaces[input.current];
			assert.ok(current);
			const { currentSpaceUid: _viewpoint, ...start } = input.config.start;
			return PreparedEngineBenchmarkSchema.parse({
				...input,
				checkpoint,
				cohort: {
					size: state.spaces.length,
					hubs: hubs.size,
				},
				metadata: {
					spaces: state.spaces.length,
					items: state.items.length,
					activeOwners: state.items.filter((row) => {
						const item = config.itemById.get(row.itemUid);
						return item?.interval !== undefined || item?.production !== undefined;
					}).length,
					currentItems: state.items.filter((row) => row.location.space === state.currentSpace)
						.length,
					currentGeometry: current.width + "×" + current.height,
					backgroundHubs: hubs.size,
					hubSlots: [
						hubs.size,
					],
					geometry,
					worldHash: createHash("sha256")
						.update(
							JSON.stringify({
								...input.config,
								start,
							}),
						)
						.digest("hex"),
					...(population === undefined
						? {}
						: {
								gameplay: population.gameplay,
							}),
				},
			});
		}),
	);
