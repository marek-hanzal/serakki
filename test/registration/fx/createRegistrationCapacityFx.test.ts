import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { it } from "@effect/vitest";
import { expect, vi } from "vitest";
import { Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import type { Database } from "~/database/type/Database";
import { createRegistrationCapacityFx } from "~/registration/fx/createRegistrationCapacityFx";

it.effect(
	"keeps the public estimate cached for 30 minutes while admission reads current verified capacity",
	() =>
		Effect.gen(function* () {
			const database = new Kysely<Database>({
				dialect: new PostgresDialect({
					pool: new Pool(),
				}),
			});
			let count = 2;
			let verified = false;
			const queryFn = vi
				.spyOn(database.getExecutor(), "executeQuery")
				.mockImplementation(async (query) => ({
					rows:
						query.parameters.length > 0
							? [
									{
										verified,
									},
								]
							: [
									{
										count,
									},
								],
				}));
			try {
				const capacity = yield* createRegistrationCapacityFx({
					database,
					limit: "250",
				});
				expect(yield* capacity.readFx).toEqual({
					status: "open",
					places: 250,
				});
				expect(yield* capacity.readFx).toEqual({
					status: "open",
					places: 250,
				});
				expect(queryFn).toHaveBeenCalledTimes(1);
				yield* capacity.admitFx("new@example.test");
				count = 250;
				expect(
					yield* capacity.admitFx("new@example.test").pipe(Effect.result),
				).toMatchObject({
					_tag: "Failure",
					failure: {
						reason: "overcrowded",
					},
				});
				verified = true;
				yield* capacity.admitFx("existing@example.test");
				expect(yield* capacity.readFx).toEqual({
					status: "open",
					places: 250,
				});
				const calls = queryFn.mock.calls.length;
				yield* TestClock.adjust("29 minutes");
				expect(yield* capacity.readFx).toEqual({
					status: "open",
					places: 250,
				});
				expect(queryFn).toHaveBeenCalledTimes(calls);
				yield* TestClock.adjust("1 minute");
				expect(yield* capacity.readFx).toEqual({
					status: "closed",
				});
				count = 245;
				yield* TestClock.adjust("30 minutes");
				expect(yield* capacity.readFx).toEqual({
					status: "few",
				});
				const raised = yield* createRegistrationCapacityFx({
					database,
					limit: "260",
				});
				verified = false;
				yield* raised.admitFx("new@example.test");
			} finally {
				yield* Effect.promise(() => database.destroy());
			}
		}),
);

it.effect(
	"fails new admissions closed on invalid configuration or database failure while preserving verified login",
	() =>
		Effect.gen(function* () {
			const database = new Kysely<Database>({
				dialect: new PostgresDialect({
					pool: new Pool(),
				}),
			});
			const queryFn = vi.spyOn(database.getExecutor(), "executeQuery").mockResolvedValue({
				rows: [
					{
						verified: true,
					},
				],
			});
			try {
				const capacity = yield* createRegistrationCapacityFx({
					database,
					limit: undefined,
				});
				expect(yield* capacity.readFx).toEqual({
					status: "unavailable",
				});
				yield* capacity.admitFx("existing@example.test");
				queryFn.mockResolvedValue({
					rows: [
						{
							verified: false,
						},
					],
				});
				expect(
					yield* capacity.admitFx("new@example.test").pipe(Effect.result),
				).toMatchObject({
					_tag: "Failure",
					failure: {
						reason: "unavailable",
					},
				});
				const configured = yield* createRegistrationCapacityFx({
					database,
					limit: "250",
				});
				queryFn.mockRejectedValue(new Error("Synthetic database outage"));
				expect(yield* configured.readFx).toEqual({
					status: "unavailable",
				});
				expect(
					yield* configured.admitFx("new@example.test").pipe(Effect.result),
				).toMatchObject({
					_tag: "Failure",
					failure: {
						reason: "unavailable",
					},
				});
			} finally {
				yield* Effect.promise(() => database.destroy());
			}
		}),
);
