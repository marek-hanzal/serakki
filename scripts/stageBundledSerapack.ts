import { createSerapackDistributionChannelFn } from "../src/serapack-artifact/fn/createSerapackDistributionChannelFn.ts";
import { SerapackDistributionChannelDefaults } from "../src/serapack-artifact/constant/SerapackDistributionChannel.ts";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { Effect } from "effect";
import { stageBundledSerapackFx } from "../src/application-build/fx/stageBundledSerapackFx.ts";

const source = process.argv[2];
const expectedProvenance = process.env.SERAKKI_EXPECTED_PROVENANCE ?? "community";
if (
	source === undefined ||
	(expectedProvenance !== "official" && expectedProvenance !== "community")
) {
	throw new Error("A Serapack source and valid expected provenance are required.");
}
stageBundledSerapackFx({
	source,
	outputDirectory: ".out/desktop/game",
	expectedProvenance,
	channel: createSerapackDistributionChannelFn({
		issuer: process.env.SERAKKI_RELEASE_ISSUER ?? SerapackDistributionChannelDefaults.issuer,
		workflow:
			process.env.SERAKKI_RELEASE_IDENTITY ?? SerapackDistributionChannelDefaults.workflow,
	}),
}).pipe(Effect.provide(NodeServices.layer), NodeRuntime.runMain);
