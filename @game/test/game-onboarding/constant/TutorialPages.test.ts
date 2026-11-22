import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { TutorialPages } from "~/game-onboarding/constant/TutorialPages";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

// The authored project, not its ignored build, is the committed side of this binding.
const project = new URL("../../../../project/serakki-tutorial/project.json", import.meta.url);

it("binds every tutorial example to a Space of the tutorial project", async () => {
	const { config } = JSON.parse(await readFile(project, "utf8"));
	const spaceUids = new Set(GameConfigSchema.parse(config).spaces.map(({ uid }) => uid));
	const bound = TutorialPages.flatMap((page) =>
		(page.layout === "pair" ? page.examples : [page.example]).flatMap(
			({ spaceUids }) => spaceUids,
		),
	);
	expect(bound.filter((uid) => !spaceUids.has(uid))).toEqual([]);
});
