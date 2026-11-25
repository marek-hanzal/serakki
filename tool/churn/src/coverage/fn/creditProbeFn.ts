import assert from "node:assert/strict";
import type { z } from "zod";
import type { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import { Uids } from "../../world/constant/Uids";
import { AtmosphereProbe } from "../constant/AtmosphereProbe";
import { ClockProbe } from "../constant/ClockProbe";
import { CounterRangeProbe } from "../constant/CounterRangeProbe";
import { HasCounterProbe } from "../constant/HasCounterProbe";
import { HintProbe } from "../constant/HintProbe";
import { LogicProbe } from "../constant/LogicProbe";
import { PrerequisiteProbe } from "../constant/PrerequisiteProbe";
import { creditCountersFn } from "./creditCountersFn";

type Item = z.infer<typeof StateItemSchema>;

/** The probe credits only the Outcomes allowed by the verified state at each pulse. */
export const creditProbeFn = (before: Item, after: Item | undefined) => {
	const gate = before.counters?.[Uids.coverageGate];
	const { initial, gates } = CounterRangeProbe;
	assert.ok(gate && (gate.value === initial || gate.value === initial + 1));
	const pulse = gate.value === initial ? "late" : "midnight";
	for (const { counterUid, late, title } of gates)
		assert.equal(
			before.counters?.[counterUid]?.value,
			pulse === "late" ? 0 : Number(late === "allows"),
			title,
		);
	for (const { uid, present } of HasCounterProbe.targets)
		assert.equal(before.counters?.[uid]?.value, present ? 0 : undefined);
	assert.equal(before.counters?.[HasCounterProbe.trailing.uid]?.value, 0);
	for (const { counterUid, present } of HasCounterProbe.gates)
		assert.equal(before.counters?.[counterUid]?.value, pulse === "late" ? 0 : Number(present));
	for (const { counterUid, allows } of LogicProbe.gates)
		assert.equal(before.counters?.[counterUid]?.value, pulse === "late" ? 0 : Number(allows));
	for (const { counterUid, allows, title } of PrerequisiteProbe.gates)
		assert.equal(
			before.counters?.[counterUid]?.value,
			pulse === "late" ? 0 : Number(allows),
			title,
		);
	for (const { counterUid, title, witness } of HintProbe.gates)
		assert.equal(
			before.counters?.[counterUid]?.value,
			Number(pulse === "midnight" && witness === undefined),
			title,
		);
	if (pulse === "late")
		for (const { counterUid } of AtmosphereProbe.gates)
			assert.equal(before.counters?.[counterUid]?.value, 0);
	const increments = [
		{
			uid: Uids.coverageGate,
			amount: 1,
		},
		...gates.map(({ counterUid, ...witness }) => ({
			uid: counterUid,
			amount: Number(witness[pulse] === "allows"),
		})),
		...ClockProbe.windows.map(({ counterUid, ...window }) => ({
			uid: counterUid,
			amount: Number(window[pulse].allows),
		})),
		...AtmosphereProbe.gates.map(({ counterUid, ...witness }) => ({
			uid: counterUid,
			amount: Number(witness[pulse] === "matchesAtmosphere" || witness[pulse] === "matchesPhase"),
		})),
		...HasCounterProbe.selfCounters.map(({ uid }) => ({
			uid,
			amount: 0,
		})),
		...HasCounterProbe.gates.map(({ counterUid, present }) => ({
			uid: counterUid,
			amount: Number(present),
		})),
		...LogicProbe.gates.map(({ counterUid, allows }) => ({
			uid: counterUid,
			amount: Number(allows),
		})),
		...PrerequisiteProbe.gates.map(({ counterUid, allows }) => ({
			uid: counterUid,
			amount: Number(allows),
		})),
		...HintProbe.gates.map(({ counterUid, witness }) => ({
			uid: counterUid,
			amount: Number(witness === undefined),
		})),
	];
	const credited = creditCountersFn(before, after, increments);
	assert.ok(credited);
	return credited;
};
