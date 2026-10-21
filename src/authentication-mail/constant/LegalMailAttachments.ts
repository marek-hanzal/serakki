import eula from "../../../EULA.md?raw";
import terms from "../../../TERMS.md?raw";
import privacy from "../../../PRIVACY.md?raw";
import playtest from "../../../PLAYTEST.md?raw";
import type { MailContent } from "../type/MailContent";

/** These exact canonical build inputs also supply the public legal documents. */
export const LegalMailAttachments: MailContent["attachments"] = [
	[
		"EULA.md",
		eula,
	],
	[
		"TERMS.md",
		terms,
	],
	[
		"PRIVACY.md",
		privacy,
	],
	[
		"PLAYTEST.md",
		playtest,
	],
].map(([filename, content]) => ({
	filename,
	content: Buffer.from(content, "utf8").toString("base64"),
	content_type: "text/markdown; charset=utf-8",
}));
