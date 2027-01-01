-- Ensure every institution has the six supported academic levels in D1.
-- Idempotent and additive: existing level IDs and student profile references are preserved.
INSERT OR IGNORE INTO academic_levels (id,institution_id,name,sort_order)
SELECT lower(hex(randomblob(16))),i.id,'100 Level',100
FROM institutions i
WHERE NOT EXISTS (SELECT 1 FROM academic_levels al WHERE al.institution_id=i.id AND al.name='100 Level');

INSERT OR IGNORE INTO academic_levels (id,institution_id,name,sort_order)
SELECT lower(hex(randomblob(16))),i.id,'200 Level',200
FROM institutions i
WHERE NOT EXISTS (SELECT 1 FROM academic_levels al WHERE al.institution_id=i.id AND al.name='200 Level');

INSERT OR IGNORE INTO academic_levels (id,institution_id,name,sort_order)
SELECT lower(hex(randomblob(16))),i.id,'300 Level',300
FROM institutions i
WHERE NOT EXISTS (SELECT 1 FROM academic_levels al WHERE al.institution_id=i.id AND al.name='300 Level');

INSERT OR IGNORE INTO academic_levels (id,institution_id,name,sort_order)
SELECT lower(hex(randomblob(16))),i.id,'400 Level',400
FROM institutions i
WHERE NOT EXISTS (SELECT 1 FROM academic_levels al WHERE al.institution_id=i.id AND al.name='400 Level');

INSERT OR IGNORE INTO academic_levels (id,institution_id,name,sort_order)
SELECT lower(hex(randomblob(16))),i.id,'500 Level',500
FROM institutions i
WHERE NOT EXISTS (SELECT 1 FROM academic_levels al WHERE al.institution_id=i.id AND al.name='500 Level');

INSERT OR IGNORE INTO academic_levels (id,institution_id,name,sort_order)
SELECT lower(hex(randomblob(16))),i.id,'600 Level',600
FROM institutions i
WHERE NOT EXISTS (SELECT 1 FROM academic_levels al WHERE al.institution_id=i.id AND al.name='600 Level');
