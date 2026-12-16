ALTER TABLE stations ADD COLUMN maximum_mark integer NOT NULL DEFAULT 100 CHECK(maximum_mark BETWEEN 1 AND 1000);
UPDATE stations SET maximum_mark=mcq_maximum(mcq) WHERE station_type='QUESTION' AND mcq IS NOT NULL AND mcq_maximum(mcq) BETWEEN 1 AND 1000;
