# Engine saturation

Open increasingly many live Spaces in one native Session and measure the work of each stage.
See [scenarios, limits and reports](../../docs/engineering/development.md#engine-saturation).

```text
mise -C tool/saturation trust
mise -C tool/saturation run install
mise -C tool/saturation run native
mise -C tool/saturation run smoke
mise -C tool/saturation run dense
```
