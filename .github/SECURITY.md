# Security policy

## Reporting a vulnerability

Report privately through this repository's **Security → Advisories → Report a
vulnerability** form (GitHub Security Advisories). That channel is private until
an advisory is published, so it is the right place for anything involving a
credential, a data path, or an unpatched defect.

Please do **not** open a public issue for a security report, and never paste a
credential value into any issue, advisory, or pull request — cite its register id
instead (see below).

Engineering detail, guards, and the full posture live in
[`docs/explanation/SECURITY.md`](../docs/explanation/SECURITY.md).

## Published notice: exposed Google API credential (`gemini-api-key-2026-08`)

**Published 2026-09-03.** This is a public notice, kept here because this is the
channel this project controls. It is a broadcast, not a direct notice to the
owning account — see the caveat at the end.

A Google API key (`GEMINI_API_KEY`, `generativelanguage`) was committed to this
repository in four `.env` commits and, separately, inlined into the client bundle
through a `VITE_`-prefixed environment variable, which Vite substitutes into
client JavaScript at build time. Both exposures are closed here:

- the `VITE_` prefix was removed, so no build republishes a key to the browser;
- the four `.env`-bearing commits were purged with `git filter-repo` on
  **2026-08-25** and the rewrite force-pushed; every remote and local ref now
  reports zero `.env`-bearing commits.

**The key is treated as permanently compromised by standing policy.** It is never
reused and never re-pointed, and any replacement is issued on an account this
project owns. That rule is enforced, not just written:
[`scripts/compromised-credentials.test.ts`](../scripts/compromised-credentials.test.ts)
fails the build if a token of that credential's issued shape reappears anywhere in
the tracked tree.

**If you own the account that issued this key**, treat it as leaked and revoke it.
Reach us through the private advisory form above and cite the register id
`gemini-api-key-2026-08`. Do not send the key value.

### What this notice does not claim

It does not claim the key was revoked. This project does not own the account, so
it cannot revoke the key and will not assume anyone else did. No direct
out-of-band notice has been sent, because no contact address for the owning
account is recorded anywhere in this repository. Clones and forks made before the
purge retain the blob, and GitHub may serve unreferenced objects by SHA for a
period. This notice closes the part that is ours; it does not close the exposure.
