import { Effect } from "effect";
import { CloudBackend } from "~/application-backend/service/CloudBackend";
import { EntitlementError } from "~/entitlement/error/EntitlementError";
import type { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";

/** Admit the complete signing batch before issuing any grant; root listings cannot widen access. */
export const requireUserFileEntitlementsFx = Effect.fn("requireUserFileEntitlementsFx")(function* (
	user: string,
	requests: readonly RemoteFileRequestSchema.Type[],
) {
	const cloud = yield* CloudBackend;
	const grants = yield* cloud.readEntitlementsFx(user).pipe(
		Effect.mapError(
			() =>
				new EntitlementError({
					reason: "unavailable",
				}),
		),
	);
	const features = new Set(grants.map(({ feature }) => feature));
	for (const request of requests) {
		if (request.path === "game/preferences.json") continue;
		const [root, directory, project] = request.path.split("/");
		let feature: string | undefined;
		if (root === "studio" && request.path.startsWith("studio/")) feature = "studio";
		else if (
			// biome-ignore lint/plugin/review-long-condition: A save entitlement requires the complete game/saves/project prefix with a nonempty project segment.
			root === "game" &&
			directory === "saves" &&
			project !== undefined &&
			project !== "" &&
			request.path.startsWith(`game/saves/${project}/`)
		)
			feature = project === encodeGameProjectFileStemFn("serakki-mini") ? "mini" : "serakki";
		if (feature === undefined || !features.has(feature))
			return yield* Effect.fail(
				new EntitlementError({
					reason: "forbidden",
				}),
			);
	}
});
