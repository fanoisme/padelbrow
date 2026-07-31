-- Persist the phone number collected at sign-up.
--
-- SignUpView passes `phone` in the auth metadata, but handle_new_user only
-- copied full_name into profiles — the phone the user typed was silently
-- discarded and the Profile page's Phone field stayed empty.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    nullif(new.raw_user_meta_data->>'phone', '')
  );
  return new;
end;
$$;
