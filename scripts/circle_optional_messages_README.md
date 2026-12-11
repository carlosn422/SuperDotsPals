# Optional Circle messages — rollout
This SQL is a staged migration draft, not a deployed migration. The current branch keeps the existing emoji-only RPC and reads existing rows without requiring the new columns. Text sends require the schema below; a failed text send does not fall back silently to an emoji.

## Local validation and rollout
1. Use the project's Supabase CLI to generate a migration with `supabase migration new circle_optional_messages` and copy the staged SQL into it. Validate using the project's local database and existing migration history; then commit the generated migration and deploy to the intended development environment.
2. Verify that authenticated approved friends can send a signal with 1–50 characters and see the same message from both accounts. Confirm direct inserts remain forbidden. Confirm blocked/removed/unrelated accounts, anonymous clients and linked child profiles cannot send text. Check that emoji-only mood reactions still honor existing RLS and mood expiration.
3. Verify empty and over-limit text is rejected, emoji-only sends still work, and the watch inbox still returns its existing shape. Verify hourly/daily limits, including mixed legacy and new sends. The new endpoint locks its own text sends; the old endpoint is unchanged, so test concurrent mixed clients before production.
4. Run database security advisors and review push privacy. Existing push triggers intentionally send only the signal/reaction notification, not custom text.
5. In the iPhone app, test both send options, custom typing, keyboard dismissal, cancellation, failed sends, duplicate taps, reward timing, Today/date-range history, VoiceOver and large text. Verify the other account receives the message, and that the previous app/watch build can still send and receive emojis.
6. Deploy the validated migration before releasing text-enabled iOS builds. Do not apply this script directly to production without review.

The updated SQL can be rerun after the earlier draft; it preserves historical messages up to 200 characters while enforcing 50 on new sends and edits. Test that older longer messages can still be marked seen.

Product decisions: optional text is attached to a single Little Signal only; mood reactions remain emoji-only, not an independent free-text chat. Group and linked family sends remain emoji-only. Shared moods retain their existing expiration and authorization. No new text appears in push or widget previews.
