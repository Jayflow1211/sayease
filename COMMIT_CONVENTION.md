# Commit convention

Follow this for every SayEase commit and tag. Existing history already uses it (`feat(ui): …`, `fix(ux): …`, `release: v1.1.5 - …`).

## Subject

```
<type>(<scope>): <imperative summary>
```

- Subject is English, imperative, no trailing period, about 72 characters.
- Body is one or two sentences on why the change exists. Skip the body only for a trivial typo or rename.
- One concern per commit. Do not mix an unrelated refactor into a feature commit.

| type | use |
| --- | --- |
| `feat` | user-visible behavior |
| `fix` | a broken behavior |
| `refactor` | same behavior, clearer structure |
| `test` | tests only |
| `chore` | build, assets, tooling |
| `docs` | documentation only |
| `release` | a version people can install or publish |

Scopes already in use: `desktop`, `ui`, `ux`, `chrome`, `site`, `server`, `video`, `store`. Omit the scope only when the change really spans the product.

## Release commit and tag

```
release: vX.Y.Z - <what shipped>
```

- Put an annotated tag `vX.Y.Z` on that commit. The tag message is `SayEase X.Y.Z`.
- Desktop: `X.Y.Z` is the `$Version` in `desktop/scripts/package-windows.ps1` and the installer name `SayEase-Setup-X.Y.Z.exe`. Desktop starts at `0.1.0`.
- Chrome: `X.Y.Z` is `version` in `chrome/static/manifest.json`. Do not reuse a desktop tag for an extension-only release; tag the extension commit with its own manifest version when that version changes.
- Do not move or delete a tag that has been pushed. Do not force-push `main`.

## Do not commit

Secrets, tokens, `.env`, `.dev.vars`, `site/downloads/`, `desktop/bin/`, `desktop/release/`, `desktop/models/`, `*.exe`, `*.dll`, and `sayease.log`.
