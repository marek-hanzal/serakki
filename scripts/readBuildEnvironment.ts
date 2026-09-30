import { SerakkiBuildEnvironmentSchema } from "../src/application-build/schema/SerakkiBuildEnvironmentSchema.ts";

const environment = SerakkiBuildEnvironmentSchema.parse({
	SERAKKI_MODE: process.env.SERAKKI_MODE,
	SERAKKI_GAME: process.env.SERAKKI_GAME,
});
console.log(`${environment.SERAKKI_MODE} ${environment.SERAKKI_GAME}`);
