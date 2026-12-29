## Summary

<!-- What does this pull request change, and why? -->

## Related issues

<!-- e.g. Closes #12, Relates to #34 -->

## Type of change

- [ ] Bug fix
- [ ] New rule (or rule improvement)
- [ ] Feature / enhancement
- [ ] Documentation only
- [ ] Maintenance / dependencies

## How was this tested?

<!-- Commands, new tests, fixtures, screenshots for UI changes. -->

```bash
npm run typecheck
npm run build
npm test
```

## Checklist

- [ ] `npm run typecheck` and `npm test` pass locally.
- [ ] New behavior is covered by tests (bug fixes include a regression test).
- [ ] `npm run docs` was run and `docs/rules.md` is up to date (when rules changed).
- [ ] Public API or CLI changes are reflected in `README.md` and `src/index.ts`.
- [ ] The change keeps the discovery-only guarantee: tools, resources, and prompts are never executed.
- [ ] No secrets, tokens, or private server source were added to commits or fixtures.
