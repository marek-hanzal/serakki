import { describe, expect, it } from "vitest";
import { toDiagnosticValueResultFn } from "~/diagnostics/fn/toDiagnosticValueResultFn";
describe("toDiagnosticValueResultFn", () => {
	it("bounds a circular object with one traversal-owned seen set", () => {
		const circular: Record<string, unknown> = {};
		circular.self = circular;

		const expected = {
			self: "[Circular]",
		};
		expect(toDiagnosticValueResultFn(circular).value).toEqual(expected);
		expect(toDiagnosticValueResultFn(circular).value).toEqual(expected);
	});

	it("contains reflection failures from an unknown diagnostic value", () => {
		const unreadable = new Proxy(
			{},
			{
				ownKeys: () => {
					throw new Error("reflection failed");
				},
			},
		);

		expect(toDiagnosticValueResultFn(unreadable).value).toBe(
			"[Unreadable: Error: reflection failed]",
		);
	});

	it("preserves hostile object keys without changing the normalized record prototype", () => {
		const hostile = Object.create(null);
		Object.defineProperty(hostile, "__proto__", {
			value: "owned",
			enumerable: true,
		});

		const normalized = toDiagnosticValueResultFn(hostile).value;

		if (normalized === null || typeof normalized !== "object" || Array.isArray(normalized)) {
			throw new Error("Expected a normalized diagnostic record.");
		}
		expect(Object.getPrototypeOf(normalized)).toBeNull();
		expect(Object.hasOwn(normalized, "__proto__")).toBe(true);
		expect(JSON.stringify(normalized)).toBe('{"__proto__":"owned"}');
	});

	it("keeps long scalars and aggregate trees inside the diagnostic transport contract", () => {
		const scalar = toDiagnosticValueResultFn(Symbol("x".repeat(9_000))).value;
		const tree = toDiagnosticValueResultFn(
			Array.from(
				{
					length: 100,
				},
				() => "\0".repeat(8_192),
			),
		);
		const record = {
			level: "error" as const,
			category: [
				"runtime",
			],
			event: "bounded-diagnostic",
			data: {
				scalar,
				tree: tree.value,
			},
		};

		if (typeof scalar !== "string") throw new Error("Expected a string scalar.");
		expect(scalar.length).toBeLessThanOrEqual(8_192);
		expect(JSON.stringify(record).length).toBeLessThan(65_536);
		// Callers record this flag so bounded evidence is never mistaken for complete evidence.
		expect(tree.truncated).toBe(true);
	});
});
