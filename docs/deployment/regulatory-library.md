# Bibliothèque Réglementaire

The `regulatoryLibrary` navigation module has two category modules: `regulatorySafety` (Sécurité Maritime) and `regulatoryTransport` (Code des Transports). Each is visible by default to Admin, Direction, Armement, Capitaine and Marin; Administration can change this matrix. Database access requires both the parent and the corresponding category to be visible through the roles held in the active company, plus active company membership. Parent, category and manager rights accumulate independently across these company roles, matching the navigation permission matrix; roles held only in another company cannot grant rights here.

Admin, Direction and Armement can add or edit references and record manual reviews. Capitaine and Marin read references and review history. These rights are enforced in RLS for actual authenticated accounts, independently of the application's profile preview.

## PDF reading in SeaPilot 3.168.3

**Lire le PDF** in a favorite and **Lire le PDF dans SeaPilot** in the watch list use the same PDF.js reader as QHSE. SeaPilot renders one page at a time without an iframe or the browser’s built-in PDF viewer. **Ouvrir le PDF** always points to the original source. **Télécharger** still retrieves the separate private attachment, which can differ from the linked document.

Deploy the client and `api/regulatory-pdf.ts` together. The public GET endpoint streams the four ministry PDFs listed in `MARITIME_PDFS` because the ministry does not provide cross-origin read access. Only the division number is sent. The endpoint rejects redirects, unknown divisions and non-PDF responses. No user credentials, stored copies, migration or new environment variables are required. Vite serves the same handler for local development and preview.

Routing uses the exact URL (ignoring fragments). If a ministry document moves, verify its new public PDF URL and update the allowlist alongside the reference. Other links load directly when their host permits cross-origin reading. If loading fails, use **Réessayer** or **Ouvrir le PDF**. Test both entry points and page navigation in Edge, including the larger Divisions 213 and 222. Run `pnpm test src/components/PdfReader src/features/qhsePolicy src/features/regulatoryLibrary server/regulatoryPdf.test.ts` before deployment.

## Optional files and links in SeaPilot 3.165.0

Apply the `regulatory_attachments` migration after personal favorites and before deploying the client. A reference can contain a title, an HTTPS link, an attachment, any combination of these or none. The page selects the category. A missing title falls back to the file name, the domain or **Référence sans titre**. The official reference keeps its existing title and URL while allowing a file to be attached.

The private `regulatory-attachments` bucket accepts one file per reference up to 20 MiB. The editor supports PDF, PNG, JPEG, WebP, Word, Excel, PowerPoint, ODT, ODS, TXT and CSV. The app downloads the private bytes using the signed-in user's session. A new upload receives a unique path under the company and category. Only the uploader can bind it, and storage policies prevent its reuse or deletion while referenced. A failed save attempts to discard the unused upload.

The review guard checks the expected URL including an empty string and the attachment path, then records both plus the file name. Replacing the link or file requires a fresh review. Previous files remain downloadable from the history while the reference is accessible. Administrative deletion also checks the confirmed attachment path. The preview keeps files in memory only. Verify using `supabase/tests/regulatory_library_access_test.sql`. Keep the migration and private objects if rolling back the client. Older clients assume every source has a URL, so avoid reverting to them after saving a file-only reference.

## Personal favorites in SeaPilot 3.164.0

On **Sécurité Maritime** and **Code des Transports**, **Mes favoris** replaces the automatic list of direct links. Open **Choisir mes favoris** or use a star in the watch list. Each change saves immediately for the signed-in user. Start with an empty selection so no links are presumed to be favorites. A star on a card removes only the personal shortcut. The watch list keeps all accessible titles, PDF readers and reviews. The official source remains available separately.

The compact portrait cards use a subject icon based on the French title, with a category fallback for unrecognized subjects. The selector and watch list show the full title. The preview keeps selections in memory until reload.

Apply `20261223135436_regulatory_personal_favorites.sql` after the removal migration and before deploying the client. The private preferences in `regulatory_favorites` pair the authenticated user with the source ID. The invoker RPC `set_regulatory_favorite` accepts a source ID and the desired state. RLS limits all reads and changes to preferences owned by the current account and to visible, active sources. Removing access or deleting a reference hides the associated shortcut. All five profiles can manage their own preferences without new rights on shared texts or reviews. The SQL fixture covers account isolation and visibility on both pages. A client rollback can leave preferences in place.

## Removing a link in SeaPilot 3.164.0

Open **Administration → Liens réglementaires** (`/modules/admin?section=regulatory`) and select **Sécurité Maritime** or **Code des Transports**. Choose **Supprimer** next to a direct link or primary source, check its title and URL, then select **Supprimer le lien**. **Annuler** or Escape leaves the source unchanged. The link leaves the company's library, watch list, counts and monthly reminders. Its past reviews remain stored and disappear from the application. An empty category still accepts new links.

Apply `supabase/migrations/20261223134342_admin_delete_regulatory_text.sql` before deploying the client. The authenticated `delete_regulatory_text` RPC requires an active company membership, the company's admin role with Administration enabled, and access to the library and selected category. It compares the confirmed ID, category, title and URL in one update. A changed or missing source returns false and the dialog offers to refresh the list. Only a successful update records the authenticated administrator and server time in `deleted_by` and `deleted_at`.

The restrictive policy on `regulatory_texts` hides removed rows and blocks subsequent edits. Review policies and the review guard require a visible source. The primary-source index applies only to active rows. Keep this migration in place during a frontend rollback so deleted links stay hidden and history remains intact.

The 23 December 2026 migration was verified with `supabase/tests/regulatory_library_access_test.sql` on SeaPilotCI and the hosted project. The transaction rolls back its test accounts, links and reviews. The same fixture runs in `pnpm test:permissions`. The client tests cover cancellation, confirmation, failed and stale requests, visibility and empty categories.

## Migration and rollout

Apply `supabase/migrations/20261001123711_regulatory_library.sql` and `supabase/migrations/20261001124152_regulatory_review_reference_index.sql` before deploying the frontend. The first creates company-scoped `regulatory_texts` and `regulatory_reviews`, explicit authenticated column grants, category RLS, immutable review guards and the module defaults. It seeds the supplied maritime source, Divisions 160/213/214/222 and the supplied Légifrance source for each existing company. The BBTM seed UUIDs match the preview reference catalog; other companies receive different UUIDs. New companies can add their references through the editor. The second covers the composite reference/company foreign key used by immutable reviews.

Also apply `supabase/migrations/20261001130851_regulatory_review_source_guard.sql` before deploying the review form's concurrency update. `recordRegulatoryReview(client, textId, draft, expectedUrl)` sends the source URL displayed when the form was opened as an expected-source token. The database locks the reference with `FOR SHARE`, rejects an omitted or changed URL with SQLSTATE `40001` (`REGULATORY_SOURCE_CHANGED`), and then fills the historical snapshots from the locked record. The client maps this response to `RegulatorySourceChangedError`, prompting the reviewer to reopen and verify the new source. The lock prevents a source edit from slipping between the comparison and recording the observation. Deployment order is database first, then frontend; a form still using the earlier API must reload before recording a review.

Run `supabase/tests/regulatory_library_access_test.sql` against the migrated database. The transaction creates independent Auth/profile/company-membership fixtures for all five roles and rolls back every fixture. It tests category and parent revocation, actual Marin/Capitaine read-only access, cross-company isolation, server-stamped attribution, immutable history, and unsafe links. No role is simulated through the administrator's UI session.

The new tables have RLS and explicit column grants even when the project's Data API setting does not grant newly created tables automatically. No anonymous or service-role credential is used in the frontend; existing Supabase configuration is sufficient.

## What a review means

A reviewer opens the official source and records either no change observed or a list of observed updates. Supabase stamps the current server time and authenticated reviewer's display name. Browser-supplied dates, identities, company IDs and title snapshots are not writable. The supplied expected URL is verified against the locked source; both historical source snapshots are filled by the server. Each entry retains the original title and URL, so editing a link does not rewrite past observations. Replacing a URL requires a fresh review of the new source; the previous source's entries remain in history. A form opened on the earlier URL cannot certify the replacement source. Application clients cannot update or delete existing reviews; corrections are new entries.

Imported references have **no pre-filled review** or fabricated update history. Dates embedded in supplied PDF names are not treated as a review date or certification that the PDF is the current legal text. The feature records manual regulatory monitoring, and does not scrape websites or automatically interpret legal changes.

The alert starts at one calendar month after the latest review, using Europe/Paris calendar time and the last valid day for shorter months (31 January → 28/29 February). Missing reviews remain visibly unreviewed. Invalid or future review dates never appear as up to date. This is an in-app alert, evaluated when the library is viewed; no email reminder or background schedule is created.

The ministry landing page and Légifrance open in a separate tab through official-source links. Légifrance may also display an access challenge.

The preview begins with six supplied references and an empty history. Additions, edits, reviews and removals share in-memory data between the library and Administration until the browser tab reloads. Production load failures are surfaced and are not replaced with fabricated reviews.

## Verification and rollback

Run `pnpm test src/features/regulatoryLibrary`, `pnpm build`, and the SQL fixture before release. Review Supabase advisors after applying the migration, then verify the GitHub commit's Vercel deployment.

Verified on 1 October 2026: the library migration was applied to the SeaPilot Supabase project and the real-account SQL fixture passed and rolled back. A follow-up read confirmed six BBTM references, zero recorded reviews and zero leftover fixture Auth users. The model/query suites passed 26 automated tests, including calendar-month/DST boundaries, replaced-source status, shared history pagination and actual role management gates. Security advisors reported no finding for the new objects; the composite foreign-key index migration addresses the new performance finding.

The concurrency guard was subsequently applied using the migration service and the updated real-account SQL fixture passed with rollback: all three manager profiles reject a stale or missing expected URL without persisting a review, then accept a review of the reopened replacement source. Model/query tests passed 28 cases, including exact expected URL transmission and the dedicated source-changed error. The migration filename matches the recorded service version; security advisors reported no finding for regulatory objects after this change.

All three migration filenames match the versions recorded by the production migration service. The initial consolidated feature/routing/permissions/administration batch passed 109 tests, and the manual/shell/calendar regression batch passed 73 tests (including 20 model cases already counted in the first batch). After the concurrency fix, the feature/routing/permissions/navigation/manual batch passed 106 tests, including four new regression cases; 166 distinct targeted tests have passed across the request. ESLint on changed TypeScript files and the final production build passed. Existing unrelated Vite bundle-size warnings remain.

The built-in browser verified the overview at 1536 × 1024 and maritime references at 390 × 844: meaningful page content, correct title/route, no framework overlay, no relevant console warnings/errors, custom link addition, review validation, status/date/update-list changes and historical source access. Real crew authorization is covered by the independent Auth fixtures and SQL tests, rather than the administrator preview.

The final local browser check also validated Division 214, then edited its demonstration title and URL: the replacement returned to “À revoir”, while the history retained the reviewed official title and PDF URL. The live source-change refusal and reload recovery are covered by the SQL fixture and page regression test.

The implementation was compared to the full-screen concept for five points: heading/subtitle copy, two category panels and navigation, navy/teal/lavender palette, outlined ship/scales/book/compass icons, and the five-column watch table. The six official references and actions remain readable; the banner and action widths were tightened to avoid extra wrapping. Intentional adaptations are the existing SeaPilot sidebar/topbar, accurate official source titles, edit/history controls and clearly labelled demo state. Mobile stacks category/direct-source panels and keeps the table horizontally scrollable within its own container. The site's layout does not overflow horizontally.

For a frontend rollback, keep the new tables and review records intact and restore the prior application release. If removing the database feature later, first export the review history and source references. Do not drop persisted reviews during an application rollback.
