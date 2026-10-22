import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readStripeTaxCountriesFn } from "../../../src/stripe/fn/readStripeTaxCountriesFn";

const document = readFileSync(
	new URL("./readStripeTaxCountriesFn.test/coverage.md", import.meta.url),
	"utf8",
);

describe("readStripeTaxCountriesFn", () => {
	it("refreshes published countries while excluding conditional Serbia for a Czech seller", () => {
		const countries = readStripeTaxCountriesFn(document);
		expect(countries).toHaveLength(81);
		expect(countries).toContain("CZ");
		expect(countries).not.toContain("RS");
		expect(countries).not.toContain("BR");
		const changed = readStripeTaxCountriesFn(document.replace("- CM\n", "- BR\n"));
		expect(changed).toContain("BR");
		expect(changed).not.toContain("CM");
	});
	it("rejects changed tax obligations and malformed or duplicated coverage instead of admitting sales", () => {
		expect(
			readStripeTaxCountriesFn(
				document.replace("### Africa", "### Africa (VAT-registered sellers only)"),
			),
		).toBeUndefined();
		expect(
			readStripeTaxCountriesFn(`New seller tax obligations.\n\n${document}`),
		).toBeUndefined();
		expect(
			readStripeTaxCountriesFn(
				document.replace("### Africa", "New seller tax obligations.\n\n### Africa"),
			),
		).toBeUndefined();
		expect(readStripeTaxCountriesFn(document.replace("- CM", "- CZ"))).toBeUndefined();
		expect(readStripeTaxCountriesFn(document.replace("- CZ\n", ""))).toBeUndefined();
		expect(readStripeTaxCountriesFn(document.replace(/^- [A-Z]{2}\n/gm, ""))).toBeUndefined();
		expect(readStripeTaxCountriesFn("unavailable")).toBeUndefined();
	});
});
