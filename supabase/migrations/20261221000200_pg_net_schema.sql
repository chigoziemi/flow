-- pg_net belongs in the extensions schema (its functions live in "net" either way).
-- It can't be moved in place, so reinstall it; this only clears its response log.
drop extension if exists pg_net;
create extension pg_net with schema extensions;
