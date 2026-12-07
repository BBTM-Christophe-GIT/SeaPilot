-- Change the threshold on draft writes and new signatures. Historical rows are left intact.
do $migration$
declare
  definition text := pg_get_functiondef('sea_operation_private.guard_copernicus_captures()'::regprocedure);
  previous_expression constant text := 'to_jsonb(canonical + 3)';
begin
  if length(definition) - length(replace(definition, previous_expression, '')) <> length(previous_expression) then
    raise exception 'Expected one canonical UKC threshold expression.';
  end if;
  execute replace(definition, previous_expression, 'to_jsonb(canonical + 2)');
end;
$migration$;

comment on function sea_operation_private.guard_copernicus_captures() is
  'Validates UKC captures and records the separate required depth threshold (canonical draught + 2 m) when an estimate is unavailable. Signed declarations are immutable.';
