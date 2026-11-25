# Engine churn

Repeatedly build, use and dismantle native workshop Inventories.
See [workloads, limits and reports](../../docs/engineering/development.md#engine-churn).

```text
mise -C tool/churn trust
mise -C tool/churn run install
mise -C tool/churn run native
mise -C tool/churn run repro
mise -C tool/churn run dense
```
