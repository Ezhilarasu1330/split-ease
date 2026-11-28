# Email sign-in setup

The hosted app uses Supabase email sign-in to identify expense creators. The Netlify ledger remains readable to visitors, but the API requires a verified account to add, edit, or delete an expense. The API assigns ownership from the verified account, not from a submitted name or payer selection.

1. Create a Supabase project and enable email sign-in.
2. In Supabase Authentication URL Configuration, set the site URL to your deployed Netlify URL and add that URL plus `http://localhost:5173/**` to the allowed redirect URLs.
3. Use Supabase's email sign-in link template. The app sends one-time links that return to the same device and site.
4. Add these values to Netlify site environment variables, then redeploy:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`

The two `SUPABASE_*` values are the same project URL and public anon key with and without the Vite prefix. Do not add a service-role key. For local Vite development, copy `.env.example` to `.env.local` and fill in the two `VITE_` values.

Existing hosted expenses have no creator recorded, so they remain visible but read-only. Expenses added after sign-in are owned by the account that created them. Each person should sign in with the same email on every device they use.
