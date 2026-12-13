# Patch · Implementation stack

## Common foundation

Build a standalone TypeScript application with a single deployment. The product plan lives in [spec.md](spec.md). These are design choices for a future build. No dependencies, accounts or cloud resources are provisioned by this document.

| Area | Choice | Responsibility |
| --- | --- | --- |
| Starter | [Cloudflare React Router + Hono](https://github.com/cloudflare/templates/tree/main/react-router-hono-fullstack-template) | Use its React, Vite and Worker wiring. Check the template at kickoff. [React + Vite + Hono](https://github.com/cloudflare/templates/tree/main/vite-react-template) is the lighter fallback. |
| Interface | React, React Router, Tailwind CSS, [shadcn/ui](https://ui.shadcn.com/docs/components), Lucide | Add only the controls in use. Verify shadcn setup. Give the main workspace its own typography and interaction design. Pair colour with labels, line styles or symbols. |
| API | Hono on Cloudflare Workers, Zod | Serve the UI and same-origin API together. Validate user changes and provider responses. Keep provider credentials on the server. |
| Storage | Cloudflare D1, optional R2 | Store ownership, revisions, editable documents and preferences in D1. Add object storage only when retaining a file serves a user need. |
| Identity | x-auth via OIDC, with hosted auth as a fallback | Use x-auth once a clean checkout can install the SDK and a new user can complete public signup, login and return to the deployed app. Otherwise choose a working hosted provider such as Supabase Auth. |
| Output | Dedicated print layout, browser print and Save as PDF | Render from the same saved or explicitly selected revision as the editor. Use readable monochrome output, Letter and A4 margins, and intentional page breaks. |
| Delivery | Wrangler, GitHub and a stable public URL | Keep example settings free of secrets. Document local setup, bindings, migrations, callbacks, deployment and known limits. |

The identity provider establishes who signed in. The application maps the verified issuer and subject to its own user, owns the session and checks access on the server. A public reader gets only the published representation. Use a second account during review to check editing boundaries.

Keep calculations in plain TypeScript so the editor, previews and print layout can use the same rules. External services supply suggestions or source material. Preserve a useful manual path when they fail. For open source, document how to configure independent credentials and retain the attribution required by reused components.

## Patch implementation

**Keep the project independent of the renderers.** One saved document links device instances, specification profiles, ports, cables, placements, anchors and mechanical constraints by ID. Keep diagram coordinates, physical measurements and panel layout separate. Pin profile revisions so a catalogue correction cannot move an existing setup without review.

| Area | Proposed approach |
| --- | --- |
| Schematic | [React Flow](https://reactflow.dev/learn/customization/handles) with illustrated SVG nodes, one handle per port and selectable custom edges. Derive the display from the project. |
| Physical scene | [Three.js](https://threejs.org/docs/) with simple reusable primitives and edge lines. Use millimetres in 3D and convert at the display boundary. Parent objects and clips to the relevant moving frames. |
| Routing | Plain TypeScript transforms produce world-space anchors. Sum segment lengths before rounding. Check desk limits and intermediate arm poses. Keep the adjustable slack allowance separate. |
| Analysis | Traverse the port graph through explicit internal links. Preserve the evidence behind every warning. A device can have physically adjacent ports that do not forward the same signal. |
| Specification lookup | Use [Perplexity Search](https://www.perplexity.ai/api-platform/search-api) from the Worker. Prefer manufacturer domains and manuals. Store links, model variants, qualifications and user-confirmed values. Use structured extraction if needed. |
| Printing | Generate linework, a schematic and tabular schedules from a single project snapshot. Reuse stable cable IDs in labels. Include scale checks for label stock. |

Use one Three.js scene with orthographic cameras at fixed orientations. A single renderer can draw into separate rectangles in one canvas. Draw only visible panes and update them on the same frame. A pointer event belongs to the pane under the cursor. Use that pane's bounds and camera for picking, then update the shared object once. Store view layout separately from physical geometry.

Use white faces, dark silhouette edges and a few fine construction lines. Hide triangulation. Keep line weights stable while moving. Select by object ID across views. Use the same projection definitions for printable linework with vector labels and dimensions. Avoid screenshots of the editing controls.

Update motion and length estimates locally on each visible frame. Save the final state of a drag or animation. A height change should never trigger a lookup. Motion confined to the desk leaves cables with both endpoints and every anchor on the same rigid assembly unchanged.

**Provider boundary.** A Perplexity account and server-side key are needed for live lookup. Send only the model query. Deduplicate repeated devices, limit signed-in requests and cap provider spending. Review before applying. A device profile can work without a photo, exact port coordinates or any generative rendering. Manual entry remains available without credentials.

## Parallel ownership

| Owner | Deliverable |
| --- | --- |
| Lead | Project document, renderer boundaries, integration, tickets, deployment and scope. |
| A · Persistence | Identity, ownership, project save/load and revision handling. |
| B · Catalogue | Model-list parsing, lookup, ambiguity review, source tracking and generic profiles. |
| C · Schematic | Port editor, selection, connection editing and printable wiring map. |
| D · Workspace | Stock shapes, fixed cameras, X-ray, desk animation, arm controls, anchor placement and projected workspace sheets. |
| E · Calculations | Port traversal, pure length and pose calculations, compatibility checks, cable schedule and labels. |
| Reviewer · Final quarter | Compare fixed and moving anchors, check multi-pane synchronization, unknown specifications, ownership, persistence and printed results. |

The workspace has the heaviest workload. Start with a desk-to-floor cable and prove the motion in two panes. Let E supply the measurements and C own shared selection interactions. Add shapes and layouts after that first integrated pass.

## GitHub workflow

The lead owns shared types, dependencies, integration and deployment. At kickoff, agree on one small example document, identify shared files and assign one owner per area. Use a GitHub issue for each independent outcome.

1. A worker claims the issue, creates a feature branch in its own Git worktree and makes incremental commits. Record decisions, blockers and changes that affect another worker in the issue.
2. Open a linked pull request. Leave a short issue handoff covering what works, where to try it, any changed assumptions, known gaps and the branch or PR. Keep merges and ticket closure with the lead.
3. The lead reads the handoff, checks the integrated build, resolves shared changes, merges while retaining the commit history and closes the issue after confirming the outcome.
4. Bring in the reviewer once the app works end to end. The reviewer tries the deployed experience, records reproducible defects and checks fixes. Skip elaborate CI/CD and dedicated test infrastructure during the initial sprint.

## First sprint

1. Scaffold the project, make the first commit, agree on interfaces, open issues and assign tasks.
2. Build in parallel, deploy early and integrate increments. Keep the primary workflow usable without optional providers.
3. Connect sign-in, editing, persistence and output on the deployed app. Cut secondary controls before cutting the end-to-end workflow.
4. Review the live product, including a fresh account, permissions, reload, edge cases, usability and print preview. Fix the highest-impact defects.
5. Document deployment and local setup, record known gaps and push the final changes.
