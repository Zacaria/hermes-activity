# Contributing

Write commit messages and pull request titles in English using the Conventional Commits format: `type(scope): description`. The scope is optional; use `!` before the colon for a breaking change.

Examples:

- `feat: add conversation filters`
- `fix: correct unread status`

Run the [Python and Desktop tests](docs/details.md#tests) before submitting a pull request.

## Checks

Pull requests check the title, every commit message, and code. Run the code checks locally:

```sh
uvx ruff@0.17.8 check .
npx --yes @biomejs/biome@2.6.12 lint .
```

Optionally run `lefthook install` to check commit messages and staged code on commit, and all code on push.
