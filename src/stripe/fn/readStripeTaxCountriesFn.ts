import { createHash } from "node:crypto";

/** Czech seller policy: domestic CZ is covered; conditional Serbian coverage stays excluded. */
export const readStripeTaxCountriesFn = (document: string) => {
	const section = document.split("## Supported countries for tax coverage\n");
	if (section.length !== 2) return undefined;
	const coverage = section[1]?.split("## Unsupported countries for tax coverage\n");
	if (coverage?.length !== 2) return undefined;
	const body = coverage[0] ?? "";
	// Only published country membership may change automatically. Review changed
	// headings and prose anywhere in the document before admitting new sales.
	const policy = document
		.replace(body, body.replace(/^- [A-Z]{2}$/gm, ""))
		.replace(/\s+/g, " ")
		.trim();
	if (
		createHash("sha256").update(policy).digest("hex") !==
		"1ef5c298c939486bef1cc5f3f6d2a20ffcc4434819dba853f1a61e785890a139"
	)
		return undefined;
	const countries = [
		...body.matchAll(/^- ([A-Z]{2})$/gm),
	].map((match) => match[1] ?? "");
	if (
		countries.length === 0 ||
		new Set(countries).size !== countries.length ||
		!countries.includes("CZ")
	)
		return undefined;
	return countries.filter((country) => country !== "RS").sort();
};
