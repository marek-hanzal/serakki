import { randomUUID } from "node:crypto";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { describe, expect } from "vitest";
import { claimLicenseFx } from "~/license/fx/claimLicenseFx";
import { assignLicenseFx } from "~/license/fx/assignLicenseFx";
import { readUserLicenseGrantsFx } from "~/license/fx/readUserLicenseGrantsFx";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("License claims", () => {
	it.effect(
		"settles concurrent claims once per exact user and preserves existing grant windows",
		() =>
			Effect.scoped(
				Effect.gen(function* () {
					const { database, pool } = yield* createTestPostgresFx();
					const user = randomUUID();
					const other = randomUUID();
					yield* Effect.tryPromise(() =>
						pool.query('INSERT INTO neon_auth."user" (id) VALUES ($1), ($2)', [
							user,
							other,
						]),
					);
					const claims = yield* Effect.all(
						[
							claimLicenseFx({
								database,
								user,
								license: "serakki-mini",
							}),
							claimLicenseFx({
								database,
								user,
								license: "serakki-mini",
							}),
						],
						{
							concurrency: "unbounded",
						},
					);
					expect(claims.map(({ status }) => status).sort()).toEqual([
						"added",
						"owned",
					]);
					expect(
						(yield* claimLicenseFx({
							database,
							user: other,
							license: "serakki-mini",
						})).status,
					).toBe("added");
					const from = new Date("2030-01-01T00:00:00.000Z");
					const to = new Date("2030-02-01T00:00:00.000Z");
					yield* assignLicenseFx({
						database,
						grant: {
							user,
							license: "serakki-mini",
							from,
							to,
						},
					});
					expect(
						(yield* claimLicenseFx({
							database,
							user,
							license: "serakki-mini",
						})).status,
					).toBe("owned");
					expect(
						yield* readUserLicenseGrantsFx({
							database,
							user,
						}),
					).toEqual([
						{
							license: "serakki-mini",
							from,
							to,
						},
					]);
					expect(
						(yield* claimLicenseFx({
							database,
							user,
							license: "missing",
						})).status,
					).toBe("missing");
				}),
			),
		20_000,
	);
});
