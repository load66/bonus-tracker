-- Private assistant summary sync. Only the signed-in owner can access their row.
-- No anonymous access, no full records or credentials, no version history.
-- Client uses revision compare-and-swap and generation checks for automatic updates.
create table public.bonustracker_assistant_summary (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  generation uuid not null,
  revision bigint not null default 1 check (revision > 0),
  summary jsonb,
  updated_at timestamptz not null default clock_timestamp(),
  constraint assistant_summary_enabled_payload check (coalesce(
    (not enabled and summary is null) or
    (enabled and summary is not null and jsonb_typeof(summary)='object'
      and summary->>'kind'='BonusTrackerEligibilitySummary'
      and summary->>'schemaVersion'='2'
      and jsonb_typeof(summary->'accounts')='array'
      and jsonb_array_length(summary->'accounts') <= 500
      and octet_length(summary::text) <= 2097152
      and not (summary ?| array['note','storageSnapshot','entries','credentials','accountNumber','routingNumber','transactions'])),false)
  )
);
alter table public.bonustracker_assistant_summary enable row level security;
alter table public.bonustracker_assistant_summary force row level security;
revoke all on public.bonustracker_assistant_summary from public, anon, authenticated;
grant select, insert, update on public.bonustracker_assistant_summary to authenticated;
create policy assistant_summary_owner_read on public.bonustracker_assistant_summary for select to authenticated
using ((select auth.uid())=owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false')='false');
create policy assistant_summary_owner_insert on public.bonustracker_assistant_summary for insert to authenticated
with check ((select auth.uid())=owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false')='false');
create policy assistant_summary_owner_update on public.bonustracker_assistant_summary for update to authenticated
using ((select auth.uid())=owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false')='false')
with check ((select auth.uid())=owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false')='false');

-- Reject unrecognized fields recursively, not merely at the top level.
-- The allowlist is the explicit privacy-safe eligibility export contract.
create function public.bonustracker_safe_summary(value jsonb, depth integer default 0)
returns boolean language plpgsql immutable security invoker set search_path = pg_catalog, public as $$
declare k text; v jsonb; s text; ty text;
begin
  if depth > 12 then return false; end if;
  ty:=jsonb_typeof(value);
  if ty='object' then
    for k,v in select key, val from jsonb_each(value) as j(key,val) loop
      if k<>all(array[
        'kind','schemaVersion','generatedAt','asOfLocalDate','appVersion','coverage','accounts',
        'current','previous','unknownProduct','unresolvedRule','bank','bankFamily','accountType','accountTypeConfidence','productType','cycle','recordGroup','cycleIndex',
        'opened','closed','bonusReceived','bonusAmount','requirementsCompleted','offerEnrollmentDate','couponEnrollmentDate','bonusOfferReceived','offerReceivedDate',
        'closedWithNegativeBalance','status','bonusStatus','repeatability','ruleStatus','rules','recordedRules','officialReviewDate','nextReviewDate','safetyBufferDays',
        'currentCustomerExcluded','mustCloseBeforeReapply','financial','basis','periodValue','periodUnit','conditional','conditionType','conditionExpected','conditionState',
        'anchorDate','anchorFallback','clearsOn','termsVerifiedAt','requirementDeadline','legacyRecordedHints','requirementDays','fundingDays','requiredFundingAmount',
        'minimumHoldDays','feeChecked','depositEvidenceSummary','recordedCount','bankConfirmedCount','bankConfirmedAmount','fundingRecordCount','bankConfirmedFundingAmount',
        'balancePeriods','requiredAmount','start','end','days','firstDay','lastDay','metric','requirements','userChecked','accountRole','requiredCount','recurrence','period','count',
        'timing','deadline','fees','role','required','requiredMinimum','feeAmount','frequency','waiver','operator','conditions','amount','value','unit',
        'payoutRule','min','max','payoutEstimate','anchor','retention','type','minimumDays','hold','holdEndsOn','holdReviewOn','holdMonths','holdBufferDays','clawbackEndsOn','safeCloseReviewDate',
        'passiveHold','separateRetention','holdCountdown','checkProgress','feePeriods','state','endsOn','reviewOn','total','done','remaining'
      ]) then return false; end if;
      if not public.bonustracker_safe_summary(v,depth+1) then return false; end if;
    end loop;
  elsif ty='array' then
    if jsonb_array_length(value)>500 then return false; end if;
    for v in select val from jsonb_array_elements(value) as j(val) loop
      if not public.bonustracker_safe_summary(v,depth+1) then return false; end if;
    end loop;
  elsif ty='string' then
    s:=value #>> '{}';
    if char_length(s)>120 or s ~ '[[:cntrl:]@]' or s ~* 'https?://' then return false; end if;
    -- Dates / ISO timestamp are the only strings allowed to contain four contiguous digits.
    if s ~ '[0-9]{4,}' and s !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T][0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?Z)?$' then return false; end if;
  elsif ty not in ('number','boolean','null') then return false;
  end if;
  return true;
end $$;
revoke all on function public.bonustracker_safe_summary(jsonb,integer) from public,anon;
grant execute on function public.bonustracker_safe_summary(jsonb,integer) to authenticated;
alter table public.bonustracker_assistant_summary add constraint assistant_summary_allowlist check(summary is null or public.bonustracker_safe_summary(summary));

create function public.bonustracker_summary_stamp()
returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  if tg_op='UPDATE' then
    if new.owner_id<>old.owner_id then raise exception 'Owner cannot change'; end if;
    if new.revision<>old.revision+1 then raise exception 'Revision conflict'; end if;
    if old.enabled=false and new.enabled=true and new.generation=old.generation then raise exception 'Explicit new generation required'; end if;
    if new.enabled=false and new.generation=old.generation then raise exception 'Revocation requires new generation'; end if;
  elsif new.revision<>1 then raise exception 'Initial revision must be one';
  end if;
  new.updated_at:=clock_timestamp();
  return new;
end $$;
revoke all on function public.bonustracker_summary_stamp() from public,anon,authenticated;
create trigger assistant_summary_stamp before insert or update on public.bonustracker_assistant_summary for each row execute function public.bonustracker_summary_stamp();
