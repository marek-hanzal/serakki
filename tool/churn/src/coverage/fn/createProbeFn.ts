import type { z } from "zod";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { Uids } from "../../world/constant/Uids";
import { itemFn } from "../../world/fn/itemFn";
import { lineFn } from "../../world/fn/lineFn";
import { AtmosphereProbe } from "../constant/AtmosphereProbe";
import { ClockProbe } from "../constant/ClockProbe";
import { CounterRangeProbe } from "../constant/CounterRangeProbe";
import { HasCounterProbe } from "../constant/HasCounterProbe";
import { HintProbe } from "../constant/HintProbe";
import { LogicProbe } from "../constant/LogicProbe";
import { PrerequisiteProbe } from "../constant/PrerequisiteProbe";

/** Each pulse tests the live gate, then advances it so the next pulse takes the other branch. */
export const createProbeFn = () =>
	({
		...itemFn(Uids.coverageProbe, "Condition probe"),
		ui: "production",
		counters: [
			{
				uid: Uids.coverageGate,
				initial: CounterRangeProbe.initial,
				min: CounterRangeProbe.initial,
			},
			...CounterRangeProbe.gates.map(({ counterUid }) => ({
				uid: counterUid,
				initial: 0,
				min: 0,
			})),
			...ClockProbe.windows.map(({ counterUid }) => ({
				uid: counterUid,
				initial: 0,
				min: 0,
			})),
			...AtmosphereProbe.gates.map(({ counterUid }) => ({
				uid: counterUid,
				initial: 0,
				min: 0,
			})),
			...HasCounterProbe.selfCounters.map(({ uid }) => ({
				uid,
				initial: 0,
				min: 0,
			})),
			...HasCounterProbe.gates.map(({ counterUid }) => ({
				uid: counterUid,
				initial: 0,
				min: 0,
			})),
			...LogicProbe.gates.map(({ counterUid }) => ({
				uid: counterUid,
				initial: 0,
				min: 0,
			})),
			...PrerequisiteProbe.gates.map(({ counterUid }) => ({
				uid: counterUid,
				initial: 0,
				min: 0,
			})),
			...HintProbe.gates.map(({ counterUid }) => ({
				uid: counterUid,
				initial: 0,
				min: 0,
			})),
		],
		conditions: [
			...CounterRangeProbe.gates.map(({ conditionUid, title, bounds }) => ({
				uid: conditionUid,
				title,
				root: {
					type: "counter" as const,
					counterUid: Uids.coverageGate,
					...bounds,
				},
			})),
			...ClockProbe.windows.map(({ conditionUid, title, min, max }) => ({
				uid: conditionUid,
				title,
				root: {
					type: "time" as const,
					min,
					max,
				},
			})),
			...AtmosphereProbe.gates.map(({ conditionUid, title, root }) => ({
				uid: conditionUid,
				title,
				root,
			})),
			...HasCounterProbe.gates.map(({ conditionUid, title, root }) => ({
				uid: conditionUid,
				title,
				root,
			})),
			...LogicProbe.gates.map(({ conditionUid, title, root }) => ({
				uid: conditionUid,
				title,
				root,
			})),
			...PrerequisiteProbe.gates.map(({ conditionUid, title, root }) => ({
				uid: conditionUid,
				title,
				root,
			})),
			...HintProbe.gates.map(({ conditionUid, title, root }) => ({
				uid: conditionUid,
				title,
				root,
			})),
		],
		interval: [
			{
				uid: Uids.coverageInterval,
				intervalMs: SimulationStepMs,
				type: "sequence",
				outcome: [
					...CounterRangeProbe.gates.map(({ conditionUid, counterUid }) => ({
						type: "counter" as const,
						available: conditionUid,
						counterUid,
						delta: 1,
					})),
					{
						type: "counter",
						counterUid: Uids.coverageGate,
						delta: 1,
					},
					...ClockProbe.windows.map(({ conditionUid, counterUid }) => ({
						type: "counter" as const,
						available: conditionUid,
						counterUid,
						delta: 1,
					})),
					...AtmosphereProbe.gates.map(({ conditionUid, counterUid }) => ({
						type: "counter" as const,
						available: conditionUid,
						counterUid,
						delta: 1,
					})),
					...HasCounterProbe.gates.map(({ conditionUid, counterUid }) => ({
						type: "counter" as const,
						available: conditionUid,
						counterUid,
						delta: 1,
					})),
					...LogicProbe.gates.map(({ conditionUid, counterUid }) => ({
						type: "counter" as const,
						available: conditionUid,
						counterUid,
						delta: 1,
					})),
					...PrerequisiteProbe.gates.map(({ conditionUid, counterUid }) => ({
						type: "counter" as const,
						available: conditionUid,
						counterUid,
						delta: 1,
					})),
					...HintProbe.gates.map(({ conditionUid, counterUid }) => ({
						type: "counter" as const,
						available: conditionUid,
						counterUid,
						delta: 1,
					})),
					{
						type: "atmosphere",
						available: AtmosphereProbe.change.conditionUid,
						atmosphereUid: Uids.clockAtmosphere,
						durationMs: AtmosphereProbe.durationMs,
					},
				],
			},
		],
		production: {
			lines: [
				lineFn(Uids.coverageJob, "Observe the two pulses", [], [], 4),
				...[
					...HintProbe.gates,
					...PrerequisiteProbe.status,
				].map(({ conditionUid, lineUid, title }) => ({
					...lineFn(lineUid, title, [], []),
					available: conditionUid,
				})),
			],
		},
	}) satisfies z.input<ItemSchema>;
