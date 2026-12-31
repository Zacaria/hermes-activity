# Contributing

Write commit messages and pull request titles in English using the Conventional Commits format: `type(scope): description`. The scope is optional; use `!` before the colon for a breaking change.

Examples:

- `feat: add conversation filters`
- `fix: correct unread status`

Run the [Python and Desktop tests](docs/details.md#tests) before submitting a pull request.

See the [Code of Conduct](CODE_OF_CONDUCT.md) and [Security policy](SECURITY.md).

## Checks

Pull requests check the title, every commit message, and code. Run the code checks locally:

```sh
uvx ruff@0.17.8 check .
npx --yes @biomejs/biome@2.6.12 lint .
```

Optionally run `lefthook install` to check commit messages and staged code on commit, and all code on push.

## Releases

Update the version, then update the changelog (replace `<version>` with the new version):

```sh
printf '{"version":"<version>"}\n' > "$TMPDIR/version.json"
npx --yes --package conventional-changelog@8.1.3 --package conventional-changelog-conventionalcommits@10.4.3 \
  conventional-changelog -p conventionalcommits -c "$TMPDIR/version.json"
```

Merge the changes, then run `gh release create v<version> --generate-notes`.
