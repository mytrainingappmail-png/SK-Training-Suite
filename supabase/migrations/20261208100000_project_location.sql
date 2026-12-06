-- Project location: where the project is on the map (shown to employees as a 3D map with the surroundings).
-- All optional - a project without a location simply shows no map.
alter table real_estate_projects add column if not exists latitude double precision;
alter table real_estate_projects add column if not exists longitude double precision;
alter table real_estate_projects add column if not exists location_label text not null default '';

alter table real_estate_projects drop constraint if exists real_estate_projects_lat_lng_range;
alter table real_estate_projects add constraint real_estate_projects_lat_lng_range
  check ((latitude is null and longitude is null)
      or (latitude between -90 and 90 and longitude between -180 and 180));

-- The nearby places (schools, hospitals, metro ...) are looked up once when the admin sets the location and kept here,
-- so employees see them instantly and never depend on a free public server being awake.
alter table real_estate_projects add column if not exists nearby_places jsonb;
