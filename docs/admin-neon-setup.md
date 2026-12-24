# Initial admin and Neon uploads

No automatic email-based privilege grant is installed. The designated initial admin address is supplied by the operator at setup time.

1. Confirm the local DATABASE_URL target before running any operator command. Apply the reviewed pending migrations separately before using the new upload workflow; this task does not apply them.
2. Start the application when authorized. Use normal email/password signup with the operator-selected email and a unique password entered only in the signup form. Complete email verification. For an existing account use the normal password-reset email flow.
3. After checking the target, provide the verified account address as `INITIAL_ADMIN_EMAIL` in the operator's temporary environment, then run `pnpm exec node --experimental-strip-types scripts/promote-initial-admin.ts --apply`. This explicit operator command promotes only that verified, non-banned account. It refuses initial promotion if another SuperAdmin exists; use that administrator's user-management UI instead. It creates no password or account. The script has not been executed.
4. Sign out and sign back in; open /admin. Existing role and impersonation checks still apply.

All five upload controls use /api/admin/media through one shared client. Upload progress indicates bytes sent; verification and attachment continue afterward. Saving is immediate once upload succeeds. Canceling a form does not delete an attached object.

Existing-title editing supplies the Anime ID. Other controls require an explicit existing Anime ID or Subtitle ID. Create the owner first. These fields attach to the supplied existing record, not a title that a creation wizard might later create. The new-title wizard creates an unpublished Anime draft first, then uploads title media against that real owner ID and finalizes the same record. Episode and movie subtitle files are held in the browser until the Episode/Subtitle owner records exist, then uploaded to Neon. A failed later step leaves unpublished records and their linked assets for admin recovery; do not retry the whole create flow blindly after a partial failure. Unpublished drafts need an explicit cleanup/review process before they can be deleted because MediaAsset foreign keys restrict deletion. Neon application URLs must not be saved as legacy fileUrl/image values.

Replacement of occupied slots and deletion require the planned asset lifecycle API. Legacy Cloudinary delivery remains. No frontend control calls Cloudinary upload or deletion. Legacy cleanup code in parent forms is retained but new controls return an empty legacy publicId.
