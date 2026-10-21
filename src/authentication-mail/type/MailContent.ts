/** Fully rendered account message; attachment bytes are canonical UTF-8 encoded as base64. */
export interface MailContent {
	readonly subject: string;
	readonly html: string;
	readonly text: string;
	readonly attachments?: readonly {
		readonly filename: string;
		readonly content: string;
		readonly content_type: string;
	}[];
}
