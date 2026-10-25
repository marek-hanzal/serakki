import { createHmac } from "node:crypto";
import { Clock, Effect } from "effect";
import { z } from "zod";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import { requireEntitlementFx } from "~/entitlement/fx/requireEntitlementFx";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";
import type { DesktopDownloadRequestSchema } from "../schema/DesktopDownloadRequestSchema";
import { recordUserDownloadFx } from "~/user-download/fx/recordUserDownloadFx";
import { DesktopDownloadUnavailableError } from "../error/DesktopDownloadUnavailableError";
import { readDesktopDownloadUnavailableReasonFn } from "../fn/readDesktopDownloadUnavailableReasonFn";

const originSchema = z.url().refine((value) => {
	const url = new URL(value);
	return (
		url.protocol === "https:" &&
		url.username === "" &&
		url.password === "" &&
		url.pathname === "/" &&
		url.search === "" &&
		url.hash === ""
	);
});

/** Every issuance reads current SQL. A Premium token covers one file for one hour. */
export const issueDesktopDownloadFx = Effect.fn("issueDesktopDownloadFx")(function* (props: {
	readonly input: DesktopDownloadRequestSchema.Type;
	readonly user: string;
	readonly database: Kysely<Database>;
	readonly readEntitlementsFx: Effect.Effect<readonly EntitlementSchema.Type[], unknown>;
	readonly publicOrigin: string | undefined;
	readonly premiumOrigin: string | undefined;
	readonly premiumKey: string | undefined;
}) {
	const mini = props.input.file.startsWith("serakki-mini-");
	yield* requireEntitlementFx(
		props.readEntitlementsFx,
		mini ? "desktop-mini" : "desktop-serakki",
	);
	const unavailableReason = readDesktopDownloadUnavailableReasonFn(props.input.file);
	if (unavailableReason !== undefined)
		return yield* Effect.fail(
			new DesktopDownloadUnavailableError({
				message: unavailableReason,
			}),
		);
	const origin = yield* Effect.try(() =>
		originSchema.parse(mini ? props.publicOrigin : props.premiumOrigin),
	);
	const path = `/download/${props.input.file}`;
	const url = `${origin.replace(/\/$/, "")}${path}`;
	const key = mini
		? undefined
		: yield* Effect.try(() => z.string().min(1).parse(props.premiumKey));
	yield* recordUserDownloadFx({
		database: props.database,
		user: props.user,
		url,
	});
	if (key === undefined) return url;
	const expires = Math.floor((yield* Clock.currentTimeMillis) / 1000) + 3600;
	const token = createHmac("sha256", key).update(`${path}${expires}`).digest("base64url");
	return `${url}?token=HS256-${token}&expires=${expires}`;
});
