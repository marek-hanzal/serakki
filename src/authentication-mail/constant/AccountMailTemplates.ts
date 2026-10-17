import { AccountMailTemplatesSchema } from "../schema/AccountMailTemplatesSchema";

declare const __SERAKKI_MAIL_TEMPLATES__: unknown;

/** The build supplies compiled HTML and text; the runtime never imports the MJML compiler. */
export const AccountMailTemplates = AccountMailTemplatesSchema.parse(__SERAKKI_MAIL_TEMPLATES__);
