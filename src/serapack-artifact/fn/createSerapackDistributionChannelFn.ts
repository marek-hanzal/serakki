/** Builds the exact offline trust policy for one repository release workflow. */
export const createSerapackDistributionChannelFn = ({
	issuer,
	workflow,
}: {
	readonly issuer: string;
	readonly workflow: string;
}) => ({
	issuer,
	subjectAlternativeName: new RegExp(`^${workflow.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}@.+$`),
});
