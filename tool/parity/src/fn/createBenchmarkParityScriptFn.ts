import type { ParityCatalogSchema } from "~parity/schema/ParityCatalogSchema";
import type { ParityScript } from "~parity/type/ParityScript";
import { ParityStateSchema } from "~parity/schema/ParityStateSchema";
import type { ParityIntent } from "~parity/type/ParityIntent";

/**
 * The benchmark world lifecycle: start, the tool Production starts of the
 * benchmark preparation, then fixed ticks. Each tick observes the published view
 * before its consumption, as the Game Worker presents it.
 */
export const createBenchmarkParityScriptFn = ({
	catalog,
	preferences,
	startProduction,
	ticks,
	stateEvery,
}: {
	readonly catalog: ParityCatalogSchema.Type;
	readonly preferences: {
		readonly simpleMode: boolean;
		readonly cheats: boolean;
	};
	readonly startProduction: boolean;
	readonly ticks: number;
	readonly stateEvery: number;
}): ParityScript => {
	const queue: ParityIntent[] = [];
	let phase: "start" | "preferences" | "prepare" | "run" = "start",
		tick = 0,
		publish = false;
	return (latest) => {
		// The Game Worker bootstrap of a new world: start, then the session preferences.
		if (phase === "start") {
			phase = "preferences";
			return {
				intent: {
					op: "game.start",
				},
				state: false,
				view: false,
			};
		}
		if (phase === "preferences") {
			phase = "prepare";
			return {
				intent: {
					op: "session.preferences",
					...preferences,
				},
				state: true,
				view: true,
			};
		}
		if (phase === "prepare") {
			phase = "run";
			if (startProduction)
				for (const item of ParityStateSchema.parse(latest?.state).state.items) {
					const productionUid = catalog.items[item.itemUid]?.production?.lines[0]?.uid;
					if (productionUid !== undefined)
						queue.push({
							op: "production.start",
							origin: "tool",
							owner: {
								itemId: item.id,
								itemUid: item.itemUid,
								location: item.location,
							},
							productionUid,
						});
				}
		}
		const queued = queue.shift();
		if (queued)
			return {
				intent: queued,
				state: queue.length === 0,
				view: false,
			};
		if (publish) {
			publish = false;
			return {
				intent: {
					op: "publication.consume",
				},
				state: false,
				view: false,
			};
		}
		if (tick === ticks) return null;
		tick++;
		publish = true;
		return {
			intent: {
				op: "simulation.advance",
				steps: 1,
			},
			state: tick % stateEvery === 0 || tick === ticks,
			view: true,
		};
	};
};
