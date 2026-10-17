import type { EtaConfig } from "eta/core";

/**
 * Curly delimiters survive MJML. Compact URL markers also let HTML-to-text
 * recognize a fallback link as its own label instead of printing it twice.
 */
export const AccountMailTemplateConfig = {
	tags: [
		"{{",
		"}}",
	],
	autoTrim: false,
} satisfies Partial<EtaConfig>;
