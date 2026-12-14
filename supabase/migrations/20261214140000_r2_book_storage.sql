-- Additive migration. All existing Drive and Supabase records remain untouched.
alter table public.books add column file_provider text not null default 'supabase'
  check (file_provider in ('supabase', 'r2'));
alter table public.books add constraint books_r2_uploaded_only
  check (file_provider = 'supabase' or source_type = 'upload');
