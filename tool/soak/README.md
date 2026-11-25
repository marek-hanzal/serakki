# Engine soak

Run one native Session with a fixed population and inspect its working set over time.
See [scenarios, limits and reports](../../docs/engineering/development.md#engine-soak).

```text
mise -C tool/soak trust
mise -C tool/soak run install
mise -C tool/soak run native
mise -C tool/soak run smoke
mise -C tool/soak run dense
```
