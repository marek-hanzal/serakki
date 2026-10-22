import { Effect } from "effect";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";

/** Admission owns the URL; repeats preserve the account's first request and its DB-clock time. */
export const recordUserDownloadFx = Effect.fn("recordUserDownloadFx")(
	(props: { readonly database: Kysely<Database>; readonly user: string; readonly url: string }) =>
		Effect.tryPromise(() =>
			props.database
				.insertInto("user_download")
				.values({
					user: props.user,
					url: props.url,
				})
				.onConflict((conflict) =>
					conflict
						.columns([
							"user",
							"url",
						])
						.doNothing(),
				)
				.execute(),
		),
);
