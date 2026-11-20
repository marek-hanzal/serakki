import { Effect } from "effect";

/** Admits project tools only while Studio has a project open. */
export const readCurrentProjectIdFx = (readProjectContextFn: () => string | undefined) =>
	Effect.try({
		try: () => {
			const current = readProjectContextFn();
			if (current === undefined)
				throw new Error(
					"No Studio project is currently open. Open a project in Serakki before using Studio tools.",
				);
			return current;
		},
		catch: (cause) => cause,
	});
