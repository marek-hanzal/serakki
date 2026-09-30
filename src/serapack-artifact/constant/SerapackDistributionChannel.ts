import { createSerapackDistributionChannelFn } from "../fn/createSerapackDistributionChannelFn";
import { SerapackReleaseChannelSchema } from "../schema/SerapackReleaseChannelSchema";

declare const __SERAKKI_RELEASE_CHANNEL__: unknown;

const releaseChannel = SerapackReleaseChannelSchema.parse(
	typeof __SERAKKI_RELEASE_CHANNEL__ === "undefined" ? null : __SERAKKI_RELEASE_CHANNEL__,
);

/** Installed builds trust only their compiled channel; source/local builds have no default identity. */
export const SerapackDistributionChannel =
	releaseChannel === null ? null : createSerapackDistributionChannelFn(releaseChannel);
