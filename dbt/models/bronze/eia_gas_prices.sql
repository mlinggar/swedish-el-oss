{{ config(materialized='incremental', incremental_strategy='delete+insert', unique_key='source_file') }}
-- payload is the Gasradar.nl TTF CSV ("gasdag,eur_per_m3,cent_per_kwh,eur_per_mwh")
-- stored as {"_raw_text": ...} by ingest; pre-TTF EIA JSON payloads are ignored.
with ranked as (
    select *, row_number() over (
        partition by input_file_name order by file_modification_time desc) as rn
    from {{ source('raw','raw_eia') }}
    where payload ? '_raw_text'
), raw as (
    select input_file_name, file_modification_time, load_tier,
           payload->>'_raw_text' as txt
    from ranked where rn = 1
    {% if is_incremental() %}
      and not exists (select 1 from {{ this }} t
        where t.source_file = ranked.input_file_name
          and t.file_modification_time >= ranked.file_modification_time)
    {% endif %}
), lines as (
    select input_file_name, load_tier, file_modification_time,
           regexp_split_to_table(txt, '\n') as ln
    from raw
)
select
    input_file_name                          as source_file,
    load_tier, file_modification_time,
    split_part(ln, ',', 1)::date             as obs_date,
    split_part(ln, ',', 4)                   as gas_price,
    'EUR/MWh'                                as units,
    'TTF'                                    as series,
    'TTF natural gas day-ahead price'        as series_description,
    'Netherlands'                            as area_name,
    'Natural gas'                            as product_name,
    null::text                               as process_name,
    jsonb_build_object('line', ln)           as data_map, now() as extracted_at
from lines
where ln ~ '^\d{4}-\d{2}-\d{2},'
