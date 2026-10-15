import { expect, it } from "vitest";
import { readMyLicenseFn } from "../../../web/my/src/launcher/fn/readMyLicenseFn";

const now = Date.parse("2026-10-15T12:00:00.000Z");
const threeDays = 3 * 24 * 60 * 60 * 1000;

it("starts displaying the license end at exactly 72 hours remaining", () => {
	const grant = {
		license: "serakki",
		from: new Date(now - 1000),
		to: new Date(now + threeDays),
	};
	expect(readMyLicenseFn(grant, now).to).toEqual(grant.to);
	expect(readMyLicenseFn(grant, now - 1).to).toBeNull();
});

it("does not present an expired license end as future availability", () => {
	const grant = {
		license: "serakki",
		from: null,
		to: new Date(now),
	};
	expect(readMyLicenseFn(grant, now - 1).to).toEqual(grant.to);
	expect(readMyLicenseFn(grant, now)).toMatchObject({
		status: "expired",
		to: null,
	});
	expect(readMyLicenseFn(grant, now + threeDays)).toMatchObject({
		status: "expired",
		to: null,
	});
});
