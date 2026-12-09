# bb-plugin-genui (fork)

This checkout is a personal fork (`fork`: `fangerya/bb-plugin-genui`) of `upstream` (`ComicBit/bb-plugin-genui`). BB loads the live plugin directly from this path on the `deploy` branch.

## Branch & PR workflow

- **Upstream features/fixes:** branch cleanly from `upstream/main` in a separate worktree (do not include this `AGENTS.md` on upstream PR branches). Push the feature branch to `fork` and open the PR against `ComicBit/bb-plugin-genui:main`.
- **Live BB deployment:** merge the feature branch into `deploy`, run `npm run typecheck`, `npm test`, and `npm run build` (`bb plugin build`), reload with `bb plugin reload genui`, and push `deploy` to `fork`.
