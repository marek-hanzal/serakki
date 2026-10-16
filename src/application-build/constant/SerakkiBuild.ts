import { SerakkiBuildSchema } from "../schema/SerakkiBuildSchema";

declare const __SERAKKI_BUILD__: unknown;

/** Immutable build inputs; the installed process never reads distribution settings from its environment. */
export const SerakkiBuild = SerakkiBuildSchema.parse(
	typeof __SERAKKI_BUILD__ === "undefined"
		? {
				mode: "game",
			}
		: __SERAKKI_BUILD__,
);
