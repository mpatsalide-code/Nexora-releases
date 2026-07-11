#!/usr/bin/env node
/* eslint-env node */
/*
  Safe admin helper to grant Nexora Premium to a Supabase user by email.
  Usage:
    SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/grant-premium.js user@example.com
*/

/* eslint-disable no-console */
const path = require('path');
const { getSupabaseAdmin } = require(path.join(__dirname, '..', 'backend', 'auth', 'supabaseAdmin.cjs'));

async function main() {
  const email = process.argv[2];
  if (!email) {
    console.error('Usage: node scripts/grant-premium.js user@example.com');
    process.exit(1);
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.');
    process.exit(1);
  }

  try {
    const { data: user, error: selectError } = await supabase
      .from('auth.users')
      .select('id, email, user_metadata')
      .eq('email', email)
      .maybeSingle();

    if (selectError) throw selectError;
    if (!user) {
      console.error('User not found for email:', email);
      process.exit(1);
    }

    const existingMeta = user.user_metadata || {};
    const newMeta = {
      ...existingMeta,
      nexoraPlusEntitlement: 'active',
      nexoraPlusActive: true,
      plusActive: true,
      nexoraPlusPackage: { status: 'active' },
    };

    // Prefer admin API if available
    if (supabase.auth && supabase.auth.admin && typeof supabase.auth.admin.updateUserById === 'function') {
      const { data: updated, error: updateError } = await supabase.auth.admin.updateUserById(user.id, { user_metadata: newMeta });
      if (updateError) throw updateError;
      console.log('Updated user via auth.admin.updateUserById:', updated?.id || user.id);
    } else {
      // Fallback: directly update auth.users row (requires service role)
      const { error: updateError } = await supabase
        .from('auth.users')
        .update({ user_metadata: newMeta })
        .eq('id', user.id);
      if (updateError) throw updateError;
      console.log('Updated auth.users row for id:', user.id);
    }

    console.log('Nexora Premium granted for', email);
  } catch (err) {
    console.error('Failed to grant premium:', err.message || err);
    process.exit(1);
  }
}

main();
