import { SerakkiBuildEnvironmentSchema } from "../schema/SerakkiBuildEnvironmentSchema";

declare const __SERAKKI_BUILD__: unknown;

/** Immutable build inputs; the installed process never reads distribution settings from its environment. */
export const SerakkiBuild = SerakkiBuildEnvironmentSchema.parse(
	typeof __SERAKKI_BUILD__ === "undefined" ? {} : __SERAKKI_BUILD__,
);
