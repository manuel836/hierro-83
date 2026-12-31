-- Hierro 83 — 0015: un coach que ya terminó no escribe ni recibe nada nuevo.

-- La app ya lo impedía; el Data API, no. Lo escrito mientras duró se sigue leyendo.
drop policy "messages send own link" on public.coach_messages;
create policy "messages send own link" on public.coach_messages
  for insert to authenticated with check (
    sender_id = (select auth.uid()) and exists (
      select 1 from public.coach_clients cc
      where cc.id = coach_messages.coach_client_id
        and cc.status = 'active'
        and (cc.coach_id = (select auth.uid()) or cc.client_id = (select auth.uid()))
    )
  );

-- Vaciar su texto sí puede: así se quita al borrar su cuenta (deleteMe).
drop policy "reviews coach edits" on public.session_reviews;
create policy "reviews coach edits" on public.session_reviews
  for update to authenticated
  using (coach_id = (select auth.uid()))
  with check (
    coach_id = (select auth.uid())
    and (
      public.is_active_coach((select auth.uid()), client_id)
      or (feedback = '' and next_session_note = '')
    )
  );

-- Contestar un check-in de un vínculo terminado se lo enseñaría a quien ya no es coach.
drop policy "check_ins client answers" on public.check_ins;
create policy "check_ins client answers" on public.check_ins
  for update to authenticated
  using (client_id = (select auth.uid()))
  with check (
    client_id = (select auth.uid()) and exists (
      select 1 from public.coach_clients cc
      where cc.id = check_ins.coach_client_id and cc.status = 'active'
    )
  );
