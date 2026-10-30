import { createFileRoute } from "@tanstack/react-router";
import { Result } from "effect";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";

/** The native route owns exact RuleSet identity encoding for all of its detail descendants. */
export const createStudioProjectIdRuleSetsRuleSetUidRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/rulesets/$ruleSetUid"
		| "/my/studio/$projectId/rulesets/$ruleSetUid"
		| "/studio-demo/studio/$projectId/rulesets/$ruleSetUid",
) =>
	createFileRoute(routeId)({
		params: {
			parse: ({ ruleSetUid }) => ({
				ruleSetUid: Result.getOrThrowWith(
					decodeRouteIdFn(ruleSetUid),
					(message) => new Error(message),
				),
			}),
			stringify: ({ ruleSetUid }) => ({
				ruleSetUid: encodeRouteIdFn(ruleSetUid),
			}),
		},
	});
