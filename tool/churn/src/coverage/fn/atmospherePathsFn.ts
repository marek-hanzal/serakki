import { AtmosphereProbe } from "../constant/AtmosphereProbe";

type Branch = {
	readonly trueHits: number;
	readonly falseHits: number;
};

/** Each verified gate predicts exactly the decisions reached before it returns. */
export const atmospherePathsFn = (
	late: number,
	midnight: number,
	pinnedContacts: number,
	native:
		| {
				readonly snapshot: Branch;
				readonly namedSpace: Branch;
				readonly missingSpace: Branch;
				readonly differentAtmosphere: Branch;
				readonly noPhase: Branch;
				readonly phase: Branch;
		  }
		| undefined,
) => {
	// The default-origin Condition guards both its Counter and the handoff.
	const observations = [
		AtmosphereProbe.change,
		...AtmosphereProbe.gates,
	].flatMap((gate) => [
		{
			space: gate.root.space.type,
			result: gate.late,
			count: late,
		},
		{
			space: gate.root.space.type,
			result: gate.midnight,
			count: midnight,
		},
	]);
	observations.push({
		space: "origin",
		result: "matchesPhase",
		count: pinnedContacts,
	});
	const tallyFn = (matchesFn: (observation: (typeof observations)[number]) => boolean) =>
		observations.reduce(
			(sum, observation) => sum + (matchesFn(observation) ? observation.count : 0),
			0,
		);
	const all = tallyFn(() => true);
	const named = tallyFn(({ space }) => space === "space");
	const missing = tallyFn(({ result }) => result === "missingSpace");
	const different = tallyFn(({ result }) => result === "differsInAtmosphere");
	const noPhase = tallyFn(({ result }) => result === "matchesAtmosphere");
	const phaseMatch = tallyFn(({ result }) => result === "matchesPhase");
	const phaseMiss = tallyFn(({ result }) => result === "differsInPhase");
	return [
		{
			path: "Atmosphere uses a shared snapshot",
			checks: all - pinnedContacts,
			hits: native?.snapshot.trueHits,
		},
		{
			path: "Atmosphere reads the contact Space and the original clock",
			checks: pinnedContacts,
			hits: native?.snapshot.falseHits,
		},
		{
			path: "Atmosphere named global",
			checks: named,
			hits: native?.namedSpace.trueHits,
		},
		{
			path: "Atmosphere physical origin",
			checks: all - named,
			hits: native?.namedSpace.falseHits,
		},
		{
			path: "Atmosphere Space missing",
			checks: missing,
			hits: native?.missingSpace.trueHits,
		},
		{
			path: "Atmosphere Space found",
			checks: all - missing,
			hits: native?.missingSpace.falseHits,
		},
		{
			path: "Effective Atmosphere differs",
			checks: different,
			hits: native?.differentAtmosphere.trueHits,
		},
		{
			path: "Effective Atmosphere matches",
			checks: noPhase + phaseMatch + phaseMiss,
			hits: native?.differentAtmosphere.falseHits,
		},
		{
			path: "Atmosphere without an exact phase",
			checks: noPhase,
			hits: native?.noPhase.trueHits,
		},
		{
			path: "Atmosphere with an exact phase",
			checks: phaseMatch + phaseMiss,
			hits: native?.noPhase.falseHits,
		},
		{
			path: "Atmosphere phase matches",
			checks: phaseMatch,
			hits: native?.phase.trueHits,
		},
		{
			path: "Atmosphere phase differs",
			checks: phaseMiss,
			hits: native?.phase.falseHits,
		},
	];
};
