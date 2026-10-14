# Clean production installation — 14 October 2026

## Verified result

A fresh installation of the exact API lockfile passed with **Node 22.23.3 / npm 10.9.9**. The official Windows archive was downloaded from `nodejs.org` and checked against its published SHA-256 before execution: `2b0ff57b049cda1bbcea2240eec20467018713c1efe1f7360c2681859b90ed71`.

API lockfile SHA-256: `3f945d51b53c6f01fef65e565f6c96eb7bcafbe852ac4ef1f8749ce2c43c747c`. Its digest was unchanged in the source and isolated installation. Neither application lockfile nor the existing workspace installation was modified.

`verify-production-install.mjs` creates a disposable installation containing only the manifest, lockfile and schema. It runs `npm ci --omit=dev --ignore-scripts`, generates a **fresh** Prisma client there, and passes that dependency directory to the existing isolated compiled-package probe. It checks the CA and missing-CA denial without starting a server or connecting to a database. Its child environment excludes operator/runtime credentials, Node hooks, dotenv pointers and user/global npm credential configuration. Only dummy server settings and permitted system variables are supplied. Cleanup paths are checked and failures suppress raw diagnostics.

The installed graph contains 391 distinct package/version pairs. Jest, ts-jest, Nest CLI and ESLint are absent. Prisma's client peer chain still installs Prisma 7.9.1, `@prisma/config` 7.9.1, TypeScript 5.9.3, deepmerge-ts 7.1.5 and mysql2 3.15.3. Production omission therefore does **not** remove the Prisma tooling/advisory chain. The initial rehearsal correctly exposed TypeScript's retained peer relationship; it was classified explicitly rather than removed or concealed.

## Fresh public-registry assessment

| Graph | Affected graph entries | Distinct underlying advisories |
| --- | --- | --- |
| Actual clean API production installation | 4 high, zero critical | 3 across deepmerge-ts/mysql2 |
| Complete API lockfile, including development | 4 high, 20 moderate, zero critical | 4 across deepmerge-ts/mysql2/sprintf-js |
| Complete web lockfile | 0 | 0 |

Graph-entry severity can include affected parent packages; it is not the severity or count of distinct underlying defects. The production findings are [deepmerge-ts recursive merge exhaustion](https://github.com/RebeccaStevens/deepmerge-ts/security/advisories/GHSA-ggr8-5vv4-36mx), [mysql2 authentication downgrade](https://github.com/sidorares/node-mysql2/security/advisories/GHSA-3f6p-5ww8-9rcr), and [mysql2 compressed-protocol exhaustion](https://github.com/sidorares/node-mysql2/security/advisories/GHSA-rgwj-5xj2-c3m3). The complete API tooling graph additionally contains [sprintf-js formatting failure](https://github.com/advisories/GHSA-hp3w-g68c-fv3c).

Public vendor registry metadata was checked again: the latest stable Prisma 7 release is 7.10.0, which still pins mysql2 3.15.3; `@prisma/config` 7.10.0 still pins deepmerge-ts 7.1.5. Prisma's `latest` tag selects an 8.0.0 release candidate. sprintf-js's latest tag remains 1.1.3, within the current advisory range. No supported fix was established for these retained chains. No override, downgrade, major/pre-release upgrade or risk acceptance was applied. See the previous [reachability assessment](DEPENDENCY_VERIFICATION_2026-10-13.md); the API uses PostgreSQL and no new MySQL/untrusted merge execution path was introduced.

## Reproduction and boundaries

With Node 22 selected, build the API and run `npm run verify:production-install` from `pigmie-api`. [npm ci](https://docs.npmjs.com/cli/v11/commands/npm-ci/) preserves the lockfile and installs into the disposable directory. Public network access is required for the fresh installation, engine generation and advisory assessment. The CI job now performs this fresh rehearsal instead of pruning the working installation, and observes both web manifest/lockfile changes because the script assesses that graph too.

The selected clean dependency installation has a focused regression preventing accidental fallback to the workspace dependencies. All 15 package-safeguard tests and 18 existing secret/staging tests passed. The final compiled API again passed the Node 22 clean rehearsal.

This is local Windows Node 22 evidence. Remote Linux CI still needs to run, and actual hosted secret-store/startup/tenant/MFA acceptance remains open. The rehearsal neither tests migrations nor applies database/provider changes. Advisory findings remain a release gate; passing compatibility checks is not a security waiver.
