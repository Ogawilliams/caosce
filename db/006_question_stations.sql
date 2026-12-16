-- ASSESSED is the existing storage code for Procedure stations.
-- Preserve all revisions, checklist identifiers, attempts and legacy rest breaks.
ALTER TABLE stations DROP CONSTRAINT stations_station_type_check;
ALTER TABLE stations DROP CONSTRAINT stations_check;
ALTER TABLE stations ADD CONSTRAINT stations_station_type_check
 CHECK (station_type IN ('ASSESSED','QUESTION','REST'));
ALTER TABLE stations ADD CONSTRAINT stations_check
 CHECK ((station_type='REST' AND weight=0)
 OR (station_type='ASSESSED' AND weight>0)
 OR (station_type='QUESTION' AND weight=0));
