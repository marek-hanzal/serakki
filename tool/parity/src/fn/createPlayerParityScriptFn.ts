// long-file: 357 lines; one seeded decision table: every gameplay intent and its deliberate invalid variants are drawn from one stream in one order.
import { GameClock } from "~/game-time/constant/GameClock";
import type { ParityCatalogSchema } from "~parity/schema/ParityCatalogSchema";
import type { ParityScript } from "~parity/type/ParityScript";
import { ParityStateSchema } from "~parity/schema/ParityStateSchema";
import type { ParityIntent, ParityItem, ParityTarget } from "~parity/type/ParityIntent";

// An identity no engine issued; canonical numbers beyond any scenario's population.
const unknownIdentity = 1_000_000;

/** Mulberry32: a small deterministic stream owned by the scenario, never the engine. */
const createRandomFn = (seed: number) => {
	let value = seed >>> 0;
	return () => {
		value = (value + 0x6d2b79f5) >>> 0;
		let mixed = Math.imul(value ^ (value >>> 15), 1 | value);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
};

/**
 * A seeded player that chooses valid and deliberately invalid gameplay intents
 * from the reference engine's canonical state. Both engines receive the same
 * intents, so every refusal is compared as well as every success.
 */
export const createPlayerParityScriptFn = ({
	catalog,
	preferences,
	restored,
	seed,
	steps,
}: {
	readonly catalog: ParityCatalogSchema.Type;
	readonly restored: boolean;
	readonly preferences: {
		readonly simpleMode: boolean;
		readonly cheats: boolean;
	};
	readonly seed: number;
	readonly steps: number;
}): ParityScript => {
	const randomFn = createRandomFn(seed);
	const pickFn = <T>(values: readonly T[]): T | undefined =>
		values.length === 0 ? undefined : values[Math.floor(randomFn() * values.length)];
	const chanceFn = (probability: number) => randomFn() < probability;
	const definitions = Object.values(catalog.items).map(({ uid }) => uid);
	const spaceSizes = new Map(
		catalog.spaces.map(({ uid, width, height }) => [
			uid,
			{
				width,
				height,
			},
		]),
	);
	const queue: ParityIntent[] = [];
	let taken = 0,
		{ cheats, simpleMode } = preferences;

	const intentFn = (state: ParityStateSchema.Type["state"]): ParityIntent => {
		const current = state.spaces.find(({ id }) => id === state.currentSpace);
		const size = current === undefined ? undefined : spaceSizes.get(current.activeDef);
		const boardItems = state.items.filter(({ location }) => location.space === state.currentSpace);
		const itemFn = ():
			| (ParityItem & {
					readonly revision: number;
			  })
			| undefined => {
			const item = pickFn(chanceFn(0.8) && boardItems.length > 0 ? boardItems : state.items);
			if (item === undefined) return undefined;
			return {
				itemId: chanceFn(0.04) ? unknownIdentity : item.id,
				itemUid: item.itemUid,
				revision: item.revision,
				location: item.location,
			};
		};
		const locationFn = () => ({
			space: chanceFn(0.03) ? unknownIdentity : state.currentSpace,
			position: {
				x: chanceFn(0.03) ? 70 : Math.floor(randomFn() * (size?.width ?? 8)),
				y: Math.floor(randomFn() * (size?.height ?? 8)),
			},
		});
		const targetFn = (): ParityTarget => {
			const location = locationFn();
			const occupant = state.items.find(
				(item) =>
					item.location.space === location.space &&
					item.location.position.x === location.position.x &&
					item.location.position.y === location.position.y,
			);
			return {
				location,
				occupant:
					occupant === undefined
						? null
						: {
								itemId: occupant.id,
								itemUid: occupant.itemUid,
							},
			};
		};
		const originFn = () =>
			pickFn([
				"board",
				"board",
				"detail",
			] as const) ?? "board";
		const roll = randomFn() * 100;
		const item = itemFn();
		if (roll < 28 || item === undefined)
			return {
				op: "simulation.advance",
				steps: 1 + Math.floor(randomFn() * 3),
			};
		const owner: ParityItem = {
			itemId: item.itemId,
			itemUid: item.itemUid,
			location: item.location,
		};
		if (roll < 36)
			return {
				op: "publication.consume",
			};
		if (roll < 48) {
			const lines = catalog.items[item.itemUid]?.production?.lines ?? [];
			return {
				op: "production.start",
				origin:
					pickFn([
						"tool",
						"board",
						"detail",
					] as const) ?? "tool",
				owner,
				productionUid: pickFn(lines)?.uid ?? unknownIdentity,
			};
		}
		if (roll < 52) {
			const job = pickFn(state.jobs);
			const jobOwner = state.items.find(({ id }) => id === job?.ownerItemId);
			return {
				op: "production.cancelJob",
				origin:
					pickFn([
						"tool",
						"board",
					] as const) ?? "tool",
				owner:
					jobOwner === undefined
						? owner
						: {
								itemId: jobOwner.id,
								itemUid: jobOwner.itemUid,
								location: jobOwner.location,
							},
				jobId: job?.id ?? unknownIdentity,
			};
		}
		if (roll < 56)
			return {
				op: "item.activate",
				origin: originFn(),
				item: owner,
			};
		if (roll < 66) {
			const origin = originFn();
			const steps = 1 + Math.floor(randomFn() * 3);
			for (let index = 0; index < steps; index++)
				queue.push({
					op: "interaction.target",
					target: targetFn(),
				});
			queue.push(
				chanceFn(0.85)
					? {
							op: "interaction.execute",
							target: targetFn(),
						}
					: {
							op: "interaction.cancel",
						},
			);
			return {
				op: "interaction.start",
				origin,
				source: owner,
			};
		}
		if (roll < 71) {
			const target = targetFn();
			if (chanceFn(0.5))
				return {
					op: "interaction.drop",
					origin: originFn(),
					source: owner,
					target,
				};
			const occupant = state.items.find(({ id }) => id === target.occupant?.itemId);
			return {
				op: "interaction.exact",
				source: {
					itemId: item.itemId,
					revision: chanceFn(0.1) ? item.revision + 1 : item.revision,
					location: item.location,
				},
				target: {
					location: target.location,
					occupant:
						occupant === undefined
							? null
							: {
									itemId: occupant.id,
									revision: occupant.revision,
								},
				},
			};
		}
		if (roll < 75)
			return {
				op: "cheat.spawnItem",
				itemUid: pickFn(definitions) ?? unknownIdentity,
				...(chanceFn(0.7)
					? {
							origin: locationFn(),
						}
					: {}),
			};
		if (roll < 78)
			return chanceFn(0.5)
				? {
						op: "cheat.removeItem",
						origin: "tool",
						item: {
							itemId: item.itemId,
							revision: chanceFn(0.1) ? item.revision + 1 : item.revision,
						},
					}
				: {
						op: "cheat.removeItem",
						origin: "board",
						item: owner,
					};
		if (roll < 80)
			return chanceFn(0.5)
				? {
						op: "cheat.setWorldTime",
						timeOfDayMs:
							Math.floor(randomFn() * (GameClock.DayMs / GameClock.MinuteMs)) * GameClock.MinuteMs,
					}
				: {
						op: "cheat.setSpeedUp",
						enabled: chanceFn(0.5),
					};
		if (roll < 82) {
			if (chanceFn(0.5)) cheats = !cheats;
			else simpleMode = !simpleMode;
			return {
				op: "session.preferences",
				simpleMode,
				cheats,
			};
		}
		if (roll < 85)
			return {
				op: "studio.relocateItem",
				itemId: item.itemId,
				location: locationFn(),
			};
		if (roll < 87) {
			const space = pickFn(state.spaces);
			return chanceFn(0.4)
				? {
						op: "studio.resetSpace",
						space: space?.id ?? unknownIdentity,
						spaceUid: space?.activeDef ?? unknownIdentity,
					}
				: {
						op: "studio.showSpace",
						space: space?.id ?? unknownIdentity,
					};
		}
		if (roll < 90)
			return {
				op: "view.select",
				detailItemId: chanceFn(0.8) ? item.itemId : null,
			};
		if (roll < 95)
			return (
				pickFn<ParityIntent>([
					{
						op: "board.read",
					},
					{
						op: "studio.instances",
						itemIds: [
							item.itemId,
						],
					},
					{
						op: "studio.productionStatus",
						ownerItemId: item.itemId,
					},
					{
						op: "studio.boardText",
					},
					{
						op: "studio.inspectState",
						itemId: chanceFn(0.5) ? item.itemId : null,
					},
				]) ?? {
					op: "board.read",
				}
			);
		if (roll < 97)
			return {
				op: "game.acknowledgeEntry",
			};
		return {
			op: "checkpoint.restore",
		};
	};

	// The Game Worker bootstrap: a new world starts, then every world receives
	// its session preferences.
	if (!restored)
		queue.push({
			op: "game.start",
		});
	queue.push({
		op: "session.preferences",
		simpleMode,
		cheats,
	});
	return (latest) => {
		if (latest === null) {
			const bootstrap = queue.shift();
			if (bootstrap)
				return {
					intent: bootstrap,
					state: true,
					view: true,
				};
		}
		if (taken === steps) return null;
		taken++;
		const queued = queue.shift();
		const intent = queued ?? intentFn(ParityStateSchema.parse(latest?.state).state);
		return {
			intent,
			state: true,
			view: intent.op === "simulation.advance" || taken % 5 === 0,
		};
	};
};
