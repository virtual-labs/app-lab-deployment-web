# Nightly database backup

`nightly-backup.yml` dumps the Supabase database every night, encrypts it and
keeps it for 30 days as a workflow artifact. The nightly connection also keeps
the free Supabase project from pausing.

Run it from a **private** repository, never from this public one.

## Restore

1. Download the artifact from the private repository's Actions tab.
2. Decrypt and restore:

   ```bash
   openssl enc -d -aes-256-cbc -pbkdf2 -in lab-deploy-YYYY-MM-DD.sql.gz.enc \
     -pass env:BACKUP_PASSPHRASE | gunzip > restore.sql
   psql "$TARGET_DATABASE_URL" -f restore.sql
   ```

Test a restore once into a throwaway PostgreSQL database (for example a
local one), never into the live Supabase project.
