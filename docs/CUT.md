# What was cut, and how to bring it back

The cut (stream #420, bet on 29 December 2026) took features out of the app. Their code is kept in git, not in the app: there is no switch that hides them. `main` as it stood before the first removal is the tag **`before-the-cut`**.

The pitch, the owner's decisions and the list of briefs are in [`docs/pitches/the-cut/`](pitches/the-cut/).

## The rules

- One pull request per feature removed, titled "cut: …". Each adds its line below.
- Stored data of a cut feature stays where it is, on devices and on the server, and is carried through sync and backups untouched. The last column says which fields those are.
- No server table or migration is removed.

## To bring a feature back

1. Find its line below and open its removal pull request.
2. Revert that pull request's merge commit on a branch from `main` (`git revert -m 1 <merge>`), or read the feature as it was with `git show before-the-cut:<path>`.
3. Resolve against what has changed since, run `npm run build:html`, and prove it as any slice.

Features that leaned on one another come back in the reverse of the order they went: the order below is the order of removal.

## The features

| Feature | What it was | Removed in | ADR | Stored fields it leaves |
|---|---|---|---|---|
