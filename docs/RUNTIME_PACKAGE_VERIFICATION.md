# API runtime package verification — 14 October 2026

The unfinished package-safeguard increment was retained and completed on `codex/four-priority-stabilization`, continuing from `46ebae7`. No database, provider, hosted deployment or financial records were changed.

Latest continuation: an actual fresh Node 22.23.3/npm 10.9.9 production installation, newly generated Prisma client and the final compiled-package probe now pass. CI performs this clean rehearsal instead of pruning the workspace installation. See [clean production verification](PRODUCTION_INSTALL_VERIFICATION_2026-10-14.md) for exact graph/advisory evidence and remaining hosted/remote-CI limits. The original `c019924` package-only evidence below is retained as historical context.

## Package contract

The API manifest allows compiled JavaScript, the public Supabase CA and Prisma schema into the npm package. The verifier rejects other assets, tests, source maps, traversal paths, missing required files and recognized credential content. Source environment files, recovery archives, private keys, migrations and maintenance scripts are excluded.

After building, run `npm run verify:runtime-package` from `pigmie-api`. It packs and extracts into a temporary directory, imports compiled modules without starting the API or connecting to a database, constructs and closes the generated Prisma client, validates the bundled X.509 CA with verified TLS enabled, then proves removal of the CA fails closed. Temporary package files are removed. Child diagnostics expose fixed verification phases only.

The isolated child uses dummy server configuration and a small system-variable allowlist. Ambient operator/runtime secrets, dotenv pointers and Node execution hooks are excluded. Dependencies resolve from the installation under examination through `NODE_PATH`; application assets come from the extracted package. This avoids Windows junction privileges while keeping compiled certificate resolution independent of the repository.

The API CI workflow runs safeguard tests, removes development dependencies with lifecycle scripts disabled, and runs the isolated verifier. Changes to the shared credential scanner also trigger API CI. CI must still execute remotely before its production-dependency result is claimed.

## Evidence and limits

Local backend/web builds, **14 package-safeguard tests**, **18 secret/staging-configuration tests**, formatting and the actual isolated package probe passed using Node 24.18.0. The web build retains its existing large-chunk warning. Current-source credential scanning passed. The local dependency installation was preserved; it contains development dependencies. CI is configured for Node 22 and a pruned installation, but this continuation does not claim remote CI or a fresh production-only installation passed.

The generated client belongs to the dependency installation, not the npm tarball. A deployment must retain its reviewed lockfile, install its intended dependency graph, generate the matching Prisma client and run this check before rollout. The tarball alone is not a complete container or deployment recipe. Remaining dependency advisories are unchanged; package checks do not fix or waive them.

No real runtime login, tenant/MFA HTTP smoke check or hosted restart runs in this offline probe. Those have separate staging evidence and require acceptance at the actual hosted destination. Existing application behavior, schema history and recovery assets were preserved.
