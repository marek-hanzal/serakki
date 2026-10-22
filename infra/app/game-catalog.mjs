// Terraform reads trusted storage and writes only disposable local card artifacts.
import { register } from "tsx/esm/api";

register();
await import("../../src/pack-catalog/script/writeCatalogArtifact.ts");
