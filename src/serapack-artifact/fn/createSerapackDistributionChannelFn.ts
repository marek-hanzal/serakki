import type { SerapackReleaseChannelSchema } from "../schema/SerapackReleaseChannelSchema";

/** Builds the exact offline trust policy for one repository release workflow. */
export const createSerapackDistributionChannelFn = ({
	issuer,
	workflow,
}: NonNullable<SerapackReleaseChannelSchema.Type>) => ({
	issuer,
	subjectAlternativeName: new RegExp(`^${workflow.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}@.+$`),
});
