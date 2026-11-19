import { fileURLToPath } from "node:url";

export const sourceAliases = {
	"~studio": fileURLToPath(new URL("./src", import.meta.url)),
	"~studio-electron": fileURLToPath(new URL(".", import.meta.url)),
	"~": fileURLToPath(new URL("../@game/src", import.meta.url)),
	"~electron": fileURLToPath(new URL("../@game", import.meta.url)),
	"~test": fileURLToPath(new URL("./test", import.meta.url)),
};
