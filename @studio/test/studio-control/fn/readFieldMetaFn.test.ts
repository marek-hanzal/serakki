import { describe, expect, it } from "vitest";
import { z } from "zod";
import { readFieldMetaFn } from "~studio/studio-control/fn/readFieldMetaFn";

describe("readFieldMetaFn", () => {
	it("reads the outermost description and the bounds through every edited wrapper", () => {
		const inner = z.number().min(0.5).max(16).describe("Inner text.");
		expect(
			readFieldMetaFn(
				inner.optional().nullable().default(2).readonly().describe("Outer text."),
			),
		).toEqual({
			description: "Outer text.",
			min: 0.5,
			max: 16,
			minExclusive: false,
			maxExclusive: false,
			integer: false,
		});
		expect(readFieldMetaFn(inner.transform(String))).toMatchObject({
			description: "Inner text.",
			min: 0.5,
			max: 16,
		});
	});

	it("admits the neighbouring integer for an exclusive integer bound and flags a decimal one", () => {
		expect(readFieldMetaFn(z.int().positive().lt(100))).toMatchObject({
			min: 1,
			max: 99,
			minExclusive: false,
			maxExclusive: false,
			integer: true,
		});
		expect(readFieldMetaFn(z.number().gt(0).lte(4).multipleOf(0.25))).toEqual({
			min: 0,
			max: 4,
			minExclusive: true,
			maxExclusive: false,
			integer: false,
			step: 0.25,
		});
	});

	it("keeps bounds plain when the number carries a catalog ID", () => {
		expect(
			readFieldMetaFn(
				z.int().min(-5).max(5).meta({
					id: "readFieldMetaFnProbe",
					description: "Catalog text.",
				}),
			),
		).toMatchObject({
			description: "Catalog text.",
			min: -5,
			max: 5,
			integer: true,
		});
	});

	it("reports no description or bounds where the schema states none", () => {
		expect(readFieldMetaFn(z.number())).toEqual({
			minExclusive: false,
			maxExclusive: false,
			integer: false,
		});
		expect(readFieldMetaFn(z.string().optional())).toEqual({
			minExclusive: false,
			maxExclusive: false,
			integer: false,
		});
	});
});
