import type { ParityIntent } from "~parity/type/ParityIntent";

/** Gameplay coverage of one scenario: how intents settled and which facts they produced. */
export interface ParityCoverage {
	readonly outcomes: Record<string, number>;
	readonly facts: Record<string, number>;
	readonly refusals: Record<string, number>;
	readonly results: Record<string, number>;
}

export const createParityCoverageFn = (): ParityCoverage => ({
	outcomes: {},
	facts: {},
	refusals: {},
	results: {},
});

const countFn = (counts: Record<string, number>, key: string) => {
	counts[key] = (counts[key] ?? 0) + 1;
};
const readFn = (value: unknown, key: string): unknown =>
	typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;

/** Adds the reference engine's canonical outcome of one intent to the coverage. */
export const tallyParityOutcomeFn = (
	coverage: ParityCoverage,
	intent: ParityIntent | "create",
	outcome: unknown,
) => {
	const op = intent === "create" ? intent : intent.op;
	const kind = String(readFn(outcome, "kind"));
	countFn(coverage.outcomes, `${op}:${kind}`);
	if (kind === "created") return;
	if (kind === "accepted") {
		const facts = readFn(outcome, "facts");
		if (Array.isArray(facts))
			for (const fact of facts) countFn(coverage.facts, String(readFn(fact, "type")));
		const value = readFn(outcome, "value");
		const resultKind = readFn(value, "kind");
		if (typeof resultKind === "number" || typeof resultKind === "string")
			countFn(
				coverage.results,
				`${op}:${resultKind}${readFn(value, "reason") === undefined ? "" : `:${String(readFn(value, "reason"))}`}`,
			);
		else if (op === "item.activate") countFn(coverage.results, `${op}:${String(value)}`);
		return;
	}
	const error = readFn(outcome, "error");
	const fields = readFn(error, "fields");
	const reason = readFn(fields, "reason") ?? readFn(readFn(error, "detail"), "reason");
	countFn(
		coverage.refusals,
		`${String(readFn(error, "code"))}${reason === undefined ? "" : `:${String(reason)}`}`,
	);
};
