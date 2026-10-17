// Terraform's entrypoint admits only public Product DTOs and writes a local artifact.
import { register } from "tsx/esm/api";

register();
await import("../../src/stripe/script/writeCatalogArtifact.ts");
