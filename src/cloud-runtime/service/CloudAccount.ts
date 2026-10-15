import { Context } from "effect";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";
/** The admitted identity belongs to this physical client document. Server admission remains request scoped. */
export const CloudAccount = Context.Service<BrowserAuth>("serakki/CloudAccount");
