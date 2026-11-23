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

	it("caps scalars and entry counts and reports the truncation", () => {
		const scalar = toDiagnosticValueResultFn(Symbol("x".repeat(9_000)));
		const tree = toDiagnosticValueResultFn(
			Array.from(
				{
					length: 101,
				},
				() => "entry",
			),
		);

		if (typeof scalar.value !== "string") throw new Error("Expected a string scalar.");
		expect(scalar.value.length).toBe(8_192);
		expect(scalar.truncated).toBe(true);
		expect(tree.value).toHaveLength(100);
		// Callers record this flag so bounded evidence is never mistaken for complete evidence.
		expect(tree.truncated).toBe(true);
	});

	it("bounds the total output of a shared-reference graph before any record guard", () => {
		// Every level shares one child 40 times; path-only cycle tracking alone would emit 40^5 leaves.
		let level: Record<string, unknown> = {
			leaf: "x".repeat(64),
		};
		for (let depth = 0; depth < 6; depth += 1) {
			const parent: Record<string, unknown> = {};
			for (let index = 0; index < 40; index += 1) parent[`child-${index}`] = level;
			level = parent;
		}
		const failure = new Error("fan-out", {
			cause: level,
		});

		const normalized = toDiagnosticValueResultFn(failure);

		expect(normalized.truncated).toBe(true);
		// The budget leaves the record envelope room below the 64 KiB diagnostic record limit.
		expect(JSON.stringify(normalized.value).length).toBeLessThanOrEqual(49_152 + 64);
		expect(JSON.stringify(normalized.value).length).toBeGreaterThan(40_000);
	});

	it("keeps an escape-heavy scalar inside the total budget", () => {
		const normalized = toDiagnosticValueResultFn(
			Array.from(
				{
					length: 20,
				},
				() => "\u0001".repeat(8_192),
			),
		);

		expect(normalized.truncated).toBe(true);
		expect(JSON.stringify(normalized.value).length).toBeLessThanOrEqual(49_152 + 64);
	});
});
