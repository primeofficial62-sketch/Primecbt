INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_agricultural-administration', i.id, d.id, 'Agricultural Administration', 'B.Agric.', 'agricultural-administration'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'agricultural-administration'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_agricultural-economics-and-farm-management', i.id, d.id, 'Agricultural Economics and Farm Management', 'B.Agric.', 'agricultural-economics-and-farm-management'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'agricultural-economics-and-farm-management'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_agricultural-extension-and-rural-development', i.id, d.id, 'Agricultural Extension and Rural Development', 'B.Agric.', 'agricultural-extension-and-rural-development'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'agricultural-extension-and-rural-development'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_animal-breeding-and-genetics', i.id, d.id, 'Animal Breeding and Genetics', 'B.Agric.', 'animal-breeding-and-genetics'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'animal-breeding-and-genetics'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_animal-nutrition', i.id, d.id, 'Animal Nutrition', 'B.Agric.', 'animal-nutrition'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'animal-nutrition'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_animal-physiology', i.id, d.id, 'Animal Physiology', 'B.Agric.', 'animal-physiology'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'animal-physiology'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_animal-production-and-health', i.id, d.id, 'Animal Production and Health', 'B.Agric.', 'animal-production-and-health'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'animal-production-and-health'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_pasture-and-range-management', i.id, d.id, 'Pasture and Range Management', 'B.Agric.', 'pasture-and-range-management'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'pasture-and-range-management'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_aquaculture-and-fisheries-management', i.id, d.id, 'Aquaculture and Fisheries Management', 'B.AFM.', 'aquaculture-and-fisheries-management'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'aquaculture-and-fisheries-management'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_environmental-management-and-toxicology', i.id, d.id, 'Environmental Management and Toxicology', 'B.Sc.', 'environmental-management-and-toxicology'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'environmental-management-and-toxicology'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_forestry-resource-management', i.id, d.id, 'Forestry Resource Management', 'B.Sc.', 'forestry-resource-management'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'forestry-and-wildlife-management'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_wildlife-and-eco-tourism-management', i.id, d.id, 'Wildlife and Eco-Tourism Management', 'B.Sc.', 'wildlife-and-eco-tourism-management'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'forestry-and-wildlife-management'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_water-resources-management-and-agro-meteorology', i.id, d.id, 'Water Resources Management and Agro-Meteorology', 'B.Sc.', 'water-resources-management-and-agro-meteorology'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'water-resources-management-and-agricultural-meteorology'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_hydrology-and-water-resources-management', i.id, d.id, 'Hydrology and Water Resources Management', 'B.Sc.', 'hydrology-and-water-resources-management'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'water-resources-management-and-agricultural-meteorology'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_climate-science-and-agricultural-meteorology', i.id, d.id, 'Climate Science and Agricultural Meteorology', 'B.Sc.', 'climate-science-and-agricultural-meteorology'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'water-resources-management-and-agricultural-meteorology'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_water-sanitation-and-hygiene', i.id, d.id, 'Water, Sanitation and Hygiene', 'B.Sc.', 'water-sanitation-and-hygiene'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'water-resources-management-and-agricultural-meteorology'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_geology', i.id, d.id, 'Geology', 'B.Sc.', 'geology'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'geology'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_crop-protection', i.id, d.id, 'Crop Protection', 'B.Agric.', 'crop-protection'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'crop-protection'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_horticulture', i.id, d.id, 'Horticulture', 'B.Agric.', 'horticulture'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'horticulture'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_plant-breeding-and-seed-technology', i.id, d.id, 'Plant Breeding and Seed Technology', 'B.Agric.', 'plant-breeding-and-seed-technology'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'plant-breeding-and-seed-technology'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_plant-physiology-and-crop-production', i.id, d.id, 'Plant Physiology and Crop Production', 'B.Agric.', 'plant-physiology-and-crop-production'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'plant-physiology-and-crop-production'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_soil-science-and-land-management', i.id, d.id, 'Soil Science and Land Management', 'B.Agric.', 'soil-science-and-land-management'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'soil-science-and-land-management'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_veterinary-medicine', i.id, d.id, 'Veterinary Medicine', 'D.V.M.', 'veterinary-medicine'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'veterinary-medicine'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_biochemistry', i.id, d.id, 'Biochemistry', 'B.Sc.', 'biochemistry'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'biochemistry'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_biotechnology', i.id, d.id, 'Biotechnology', 'B.Sc.', 'biotechnology'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'biotechnology'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_microbiology', i.id, d.id, 'Microbiology', 'B.Sc.', 'microbiology'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'microbiology'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_public-health', i.id, d.id, 'Public Health', 'B.Sc.', 'public-health'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'public-health'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_pure-and-applied-botany', i.id, d.id, 'Pure and Applied Botany', 'B.Sc.', 'pure-and-applied-botany'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'pure-and-applied-botany'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_pure-and-applied-zoology', i.id, d.id, 'Pure and Applied Zoology', 'B.Sc.', 'pure-and-applied-zoology'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'pure-and-applied-zoology'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_computer-science', i.id, d.id, 'Computer Science', 'B.Sc.', 'computer-science'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'computer-science'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_software-engineering', i.id, d.id, 'Software Engineering', 'B.Sc.', 'software-engineering'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'software-engineering-and-information-systems'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_information-systems', i.id, d.id, 'Information Systems', 'B.Sc.', 'information-systems'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'software-engineering-and-information-systems'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_information-technology', i.id, d.id, 'Information Technology', 'B.Sc.', 'information-technology'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'information-technology-and-information-communication-technology'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_information-and-communication-technology', i.id, d.id, 'Information and Communication Technology', 'B.Sc.', 'information-and-communication-technology'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'information-technology-and-information-communication-technology'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_cyber-security', i.id, d.id, 'Cyber Security', 'B.Sc.', 'cyber-security'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'cyber-security-and-data-science'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_data-science', i.id, d.id, 'Data Science', 'B.Sc.', 'data-science'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'cyber-security-and-data-science'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_agricultural-engineering', i.id, d.id, 'Agricultural Engineering', 'B.Eng.', 'agricultural-engineering'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'agricultural-and-bio-resources-engineering'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_civil-engineering', i.id, d.id, 'Civil Engineering', 'B.Eng.', 'civil-engineering'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'civil-engineering'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_electrical-and-electronics-engineering', i.id, d.id, 'Electrical and Electronics Engineering', 'B.Eng.', 'electrical-and-electronics-engineering'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'electrical-electronics-engineering'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_mechanical-engineering', i.id, d.id, 'Mechanical Engineering', 'B.Eng.', 'mechanical-engineering'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'mechanical-engineering'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_mechatronics-engineering', i.id, d.id, 'Mechatronics Engineering', 'B.Eng.', 'mechatronics-engineering'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'mechatronics-engineering'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_accounting', i.id, d.id, 'Accounting', 'B.Sc.', 'accounting'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'accounting'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_banking-and-finance', i.id, d.id, 'Banking and Finance', 'B.Sc.', 'banking-and-finance'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'banking-and-finance'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_entrepreneurial-studies', i.id, d.id, 'Entrepreneurial Studies', 'B.Sc.', 'entrepreneurial-studies'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'entrepreneurial-studies'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_library-and-information-science', i.id, d.id, 'Library and Information Science', 'B.Sc.', 'library-and-information-science'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'library-and-information-science'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_food-science-and-technology', i.id, d.id, 'Food Science and Technology', 'B.Sc.', 'food-science-and-technology'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'food-science-and-technology'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_home-science-and-management', i.id, d.id, 'Home Science and Management', 'B.Sc.', 'home-science-and-management'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'home-science-and-management'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_clothing-and-textile-design', i.id, d.id, 'Clothing and Textile Design', 'B.Sc.', 'clothing-and-textile-design'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'home-science-and-management'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_hospitality-and-tourism-management', i.id, d.id, 'Hospitality and Tourism Management', 'B.Sc.', 'hospitality-and-tourism-management'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'hospitality-and-tourism-management'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_nutrition-and-dietetics', i.id, d.id, 'Nutrition and Dietetics', 'B.Sc.', 'nutrition-and-dietetics'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'nutrition-and-dietetics'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_chemistry', i.id, d.id, 'Chemistry', 'B.Sc.', 'chemistry'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'chemistry'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_industrial-chemistry', i.id, d.id, 'Industrial Chemistry', 'B.Sc.', 'industrial-chemistry'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'chemistry'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_mathematics', i.id, d.id, 'Mathematics', 'B.Sc.', 'mathematics'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'mathematics'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_statistics', i.id, d.id, 'Statistics', 'B.Sc.', 'statistics'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'statistics'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_physics', i.id, d.id, 'Physics', 'B.Sc.', 'physics'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'physics'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO programmes (id, institution_id, department_id, name, award, slug)
SELECT 'prg_funaab_geophysics', i.id, d.id, 'Geophysics', 'B.Sc.', 'geophysics'
FROM institutions i JOIN departments d ON d.institution_id = i.id AND d.slug = 'physics'
WHERE i.slug = 'funaab';
