-- Add the two NUC-approved 2025/2026 undergraduate programmes to the FUNAAB directory.
-- Department/programme identities are supported by official FUNAAB college and staff records.
INSERT OR IGNORE INTO departments (id,institution_id,faculty_id,name,slug)
SELECT 'dep_funaab_accounting-and-cooperative-studies',i.id,f.id,'Accounting and Cooperative Studies','accounting-and-cooperative-studies'
FROM institutions i JOIN faculties f ON f.institution_id=i.id AND f.slug='college-of-entrepreneurial-and-development-studies'
WHERE i.slug='funaab';
INSERT OR IGNORE INTO departments (id,institution_id,faculty_id,name,slug)
SELECT 'dep_funaab_development-studies',i.id,f.id,'Development Studies','development-studies'
FROM institutions i JOIN faculties f ON f.institution_id=i.id AND f.slug='college-of-entrepreneurial-and-development-studies'
WHERE i.slug='funaab';
INSERT OR IGNORE INTO programmes (id,institution_id,department_id,name,award,slug,status)
SELECT 'prg_funaab_cooperative-studies',i.id,d.id,'Cooperative Studies','B.Sc.','cooperative-studies','active'
FROM institutions i JOIN departments d ON d.institution_id=i.id AND d.slug='accounting-and-cooperative-studies'
WHERE i.slug='funaab';
INSERT OR IGNORE INTO programmes (id,institution_id,department_id,name,award,slug,status)
SELECT 'prg_funaab_development-studies',i.id,d.id,'Development Studies','B.Sc.','development-studies','active'
FROM institutions i JOIN departments d ON d.institution_id=i.id AND d.slug='development-studies'
WHERE i.slug='funaab';
