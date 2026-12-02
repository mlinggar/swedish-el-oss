{{ config(materialized='incremental', incremental_strategy='delete+insert',
          unique_key='_key', schema='silver') }}
-- gas_price arrives as TTF in EUR/MWh; keep the gas_price_usd_mmbtu contract by
-- converting EUR/MWh -> EUR/MMBtu (x 0.293071) -> USD/MMBtu (x usd_per_eur).
with src as (
    select g.*,
           md5(coalesce(obs_date::text, '~') || '|' || coalesce(series, '~')) as _key,
           0 as _prio,
           file_modification_time as _fmod
    from {{ ref('eia_gas_prices') }} g
),
new_rows as (
    select * from src s
    {% if is_incremental() %}
    where s._fmod > (select coalesce(max(_fmod), '-infinity')::timestamptz from {{ this }})
      and not exists (
          select 1 from {{ this }} t
          where t._key = s._key
            and (t._prio < s._prio or (t._prio = s._prio and t._fmod > s._fmod)))
    {% endif %}
),
deduped as (
    select * from (
        select s.*,
               row_number() over (partition by s._key order by s._prio asc, s._fmod desc) as rn
        from new_rows s
    ) x where rn = 1
)
select
    d.obs_date                    as gas_date,
    (nullif(trim(d.gas_price), '')::numeric * 0.293071)
        * coalesce(usd.rate, eusd.rate) as gas_price_usd_mmbtu,
    d.series, d.units, d.source_file, d.load_tier,
    now() as silver_generated_at,
    d._key, d._prio, d._fmod
from deduped d
left join lateral (
    select rate from {{ ref('fx_rates_daily') }}
    where currency = 'USD' and obs_date <= d.obs_date
    order by obs_date desc limit 1) usd on true
left join lateral (
    select rate from (
        select rate, row_number() over (order by obs_date asc) as rn
        from {{ ref('fx_rates_daily') }} where currency = 'USD') t
    where rn = 1) eusd on true
