import { Effect } from "effect";
import { Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import { expect, it, vi } from "vitest";
import type { Database } from "~/database/type/Database";
import { MailError } from "~/authentication-mail/error/MailError";
import { completeHostedRegistrationFx } from "~/registration/fx/completeHostedRegistrationFx";

const settlement = vi.hoisted(() => ({
	termsFn: vi.fn(),
	customerFn: vi.fn(),
}));
// The unchanged SQL/account owners are replaced only to prove welcome sequencing at completion.
vi.mock("~/database/fx/withDatabaseTransactionFx", () => ({
	withDatabaseTransactionFx: () => Effect.sync(settlement.termsFn),
}));
vi.mock("~/stripe/fx/ensureStripeCustomerFx", () => ({
	ensureStripeCustomerFx: () => Effect.try(settlement.customerFn),
}));

it("sends welcome after account settlement, keeps mail outages harmless and skips completed revisits", async () => {
	const database = new Kysely<Database>({
		dialect: new PostgresDialect({
			pool: new Pool(),
		}),
	});
	const lookupFn = vi.spyOn(database.getExecutor(), "executeQuery").mockResolvedValue({
		rows: [],
	});
	const events: string[] = [];
	settlement.termsFn.mockImplementation(() => events.push("terms"));
	settlement.customerFn.mockImplementationOnce(() => {
		throw new Error("Synthetic setup failure");
	});
	settlement.customerFn.mockImplementation(() => events.push("customer"));
	const sendFx = vi.fn(() =>
		Effect.gen(function* () {
			expect(events.slice(-2)).toEqual([
				"terms",
				"customer",
			]);
			return yield* Effect.fail(
				new MailError({
					reason: "unavailable",
				}),
			);
		}),
	);
	const session = {
		user: {
			id: "account-one",
			email: "player@example.test",
		},
		cookies: [
			"renewed=session",
		],
	};
	const completeFx = completeHostedRegistrationFx({
		database,
		session,
		customer: {
			createFx: () => Effect.die("Unexpected provider call"),
		},
		welcome: {
			sendFx,
		},
	});
	try {
		expect((await Effect.runPromise(completeFx.pipe(Effect.result)))._tag).toBe("Failure");
		expect(sendFx).not.toHaveBeenCalled();
		expect(await Effect.runPromise(completeFx)).toEqual(session);
		expect(sendFx).toHaveBeenCalledOnce();
		lookupFn.mockResolvedValue({
			rows: [
				{
					user: session.user.id,
				},
			],
		});
		expect(await Effect.runPromise(completeFx)).toEqual(session);
		expect(sendFx).toHaveBeenCalledOnce();
		expect(settlement.customerFn).toHaveBeenCalledTimes(2);
	} finally {
		await database.destroy();
	}
});
