# Patch

[Open Patch](https://patch.northstarsoftware.com/) to plan the wiring on a standing desk. The starter desk is editable without signing in. Use **?** for the controls and build identifier.

## A two-minute check

1. Select **C01** in the sample workspace. At 720 mm and 0°, the route measures 2,238 mm. The installed 2.5 m cable has 112 mm left after the 150 mm allowance.
2. Press **Extend**. The tower stays on the floor. At 1,220 mm and 0° the route measures 2,672 mm. The cable falls 172 mm short of the route and 322 mm short of the preferred length.
3. Use **Show worst pose**. The longest sampled route is 2,688 mm. Change **Installed** to **3** metres and press Enter. Expect 162 mm spare including the allowance.
4. Try **X-ray** and drag clip 2 on the tray. Double-click a cable to place another clip. Undo with Ctrl+Z. In **Schematic**, move a symbol and verify the physical length stays the same.
5. In **Blueprint**, choose the physical views, wiring, schedule, routing and labels you need. Compare C01 with the inspector. Print at 100% on Letter or A4 with browser headers and footers disabled. Measure the 50 mm reference line before cutting the 78 × 18 mm labels.

## Your projects

Open the desk name to rename a draft, start a blank desk, load the example or open a saved project. **Add equipment** accepts generic shapes or one model per line, including quantities such as `2 × Dell S2721QS`. Review types, dimensions and sources before adding. Adjust ports in the inspector. **Reuse saved equipment** copies selected devices from the listed revision into the current desk and assigns fresh placements. Changes to one copy cannot update another desk.

Sign in on the canonical site with North Star Accounts. Save explicitly with **Ctrl+S**. Unsaved changes can be lost on reload. Patch stores a temporary draft in the tab during sign-in when needed. Saving records geometry, wiring, schematic positions, camera choices, X-ray and selection. View changes alone do not flag the document as edited. Each save appends a revision. The history picker shows up to 100 recent revisions. Saving an older revision creates a copy. If another tab saved first, reopen its version or save your own copy. Blueprint uses the displayed revision or current draft.

Private project access is checked on the Worker using the verified issuer and subject. The Patch session lasts eight hours. The app requests only the OpenID identity scope. Signing out ends the Patch session on this browser.

### Estimates and limits

- The physical model sums straight 3D segments through the chosen anchors in millimetres. Slack is separate. It checks both relevant desk limits, current angles and arm samples every 5° from −60° to +60°. It checks coupled pairs together and uses a bounded search for three or more interacting arms. Allow for unsampled positions, collisions, cable stiffness, bends and sag.
- Profiles are snapshots. Generic dimensions and port locations need review. Device placement is an editable starting point. Crowded labels and equipment can overlap.
- USB data requests follow explicit links on supported generic hubs and docks to compare port and cable ratings up to the host. Power and display checks cover each individual cable and its ports. Unknown evidence stays unknown. Model-specific forwarding, host restrictions, power budgets and end-to-end bandwidth are incomplete.
- Live search is optional. An explicit signed-in search sends the model name with a specification query to Perplexity. Keep private information out of model names. The Worker reuses results across users for 30 days. Each user gets up to five uncached attempts per UTC day. The database permits 100 attempts total including failures. This cap does not reset daily. Manual entry stays available.
- Each save request is limited to 512 KiB, 256 devices, 512 cables, 128 ports per device and 128 anchors per cable.

## Development

Use Git, Node 22.24 or compatible and npm. The UI uses React, Vite, custom CSS, Three.js, SVG projections and React Flow. The Hono Worker serves the same-origin API and static assets. Zod validates documents, D1 holds revisions and sessions, and jose verifies OIDC tokens. No private SDK is required.

```sh
npm ci
npm run check
npm test
npm run build
npm run dev
```

Vite alone runs the anonymous editor. For a local Worker with isolated D1 storage, build first, then run the following commands. Rebuild after frontend edits.

```sh
npm exec -- wrangler d1 migrations apply patch --local
npm run preview
```

A local Worker can serve the editor and health check without live credentials. To test sign-in use a separately registered HTTPS origin and test credentials. Set the matching public configuration and use an ignored local `.dev.vars` for test secrets. Never put secret values in the client bundle, Git or logs.

## Deployment

The checked-in Wrangler configuration targets the live Patch service. For a separate deployment change the Worker name, database name and ID, origin and OIDC client before any remote command. Bind the target D1 database as `DB` and the built `dist` directory as `ASSETS`. Configure the custom domain on the intended Worker in Cloudflare. The workers.dev URL is for anonymous smoke checks.

1. Register a confidential OIDC client for the exact callback `APP_ORIGIN/auth/callback`. Configure `APP_ORIGIN` without a trailing slash, `ISSUER` and `CLIENT_ID` in Worker variables. Production uses `https://patch.northstarsoftware.com/auth/callback`. The implementation expects discovery under the issuer, same-origin endpoints, PKCE S256, client secret basic authentication and EdDSA ID tokens.
2. Set `CLIENT_SECRET` and `SESSION_SECRET` as Worker secrets through Cloudflare or interactive `wrangler secret put`. Use 32 random bytes encoded as unpadded base64url for the session secret. Set `PERPLEXITY_API_KEY` only to enable live search.
3. From a clean checkout, run the checks, tests and build above. Confirm the Cloudflare account, Worker and D1 binding in the dry run. Review pending migrations and record the current working Worker version before releasing. Substitute your database name for `patch` if changed.

```sh
npm exec -- wrangler deploy --dry-run
npm exec -- wrangler d1 migrations list patch --remote
npm exec -- wrangler d1 migrations apply patch --remote
npm exec -- wrangler deploy
```

4. Compare [build.json](https://patch.northstarsoftware.com/build.json) with `git rev-parse --short=10 HEAD`. A dirty build carries a `-dev` suffix. Check [health](https://patch.northstarsoftware.com/api/health), run the sample above, then sign in, save, sign out and reopen after signing in. Check that another identity cannot list or open the project. Verify paper scale on the target printer.
5. If necessary, roll back to the recorded working Worker version in Cloudflare after confirming compatibility with the current schema and bindings. Retain D1 data. Use forward-compatible migrations and handle data repairs separately.

See [product scope](spec.md), [original stack proposal](stack.md), [license](LICENSE) and [third-party notices](https://patch.northstarsoftware.com/notices.txt).
