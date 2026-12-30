# Examples

Offline, seed-driven scripts. No network.

```bash
npx tsx examples/simulate-person.ts
npx tsx examples/under-report-identifiability.ts
npx tsx examples/baseline-benchmark.ts
npx tsx examples/estimator-benchmark.ts
npx tsx examples/forecast-benchmark.ts
npx tsx examples/evaluate-benchmark.ts
```

They import the public API from `src/index.ts`. Use `namespacedSeed` so example
runs stay in the `development` or `heldOutEvaluation` namespaces and do not
collide with later parameter-selection work.
