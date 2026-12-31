-- Additive, idempotent recovery of the FUNAAB academic catalogue definitions found in the repository.
-- Does not touch student profiles, courses, payments, subscriptions, or existing catalogue rows.
-- Existing institution rows are matched by slug; existing faculty/department/level rows are left intact.
INSERT OR IGNORE INTO institutions (id, name, slug, status)
VALUES ('inst_funaab', 'Federal University of Agriculture, Abeokuta', 'funaab', 'active');

INSERT OR IGNORE INTO faculties (id, institution_id, name, slug)
SELECT 'fac_funaab_college-of-agricultural-management-and-rural-development', id, 'College of Agricultural Management and Rural Development', 'college-of-agricultural-management-and-rural-development'
FROM institutions WHERE slug = 'funaab';
INSERT OR IGNORE INTO faculties (id, institution_id, name, slug)
SELECT 'fac_funaab_college-of-animal-science-and-livestock-production', id, 'College of Animal Science and Livestock Production', 'college-of-animal-science-and-livestock-production'
FROM institutions WHERE slug = 'funaab';
INSERT OR IGNORE INTO faculties (id, institution_id, name, slug)
SELECT 'fac_funaab_college-of-biosciences', id, 'College of Biosciences', 'college-of-biosciences'
FROM institutions WHERE slug = 'funaab';
INSERT OR IGNORE INTO faculties (id, institution_id, name, slug)
SELECT 'fac_funaab_college-of-computing-sciences', id, 'College of Computing Sciences', 'college-of-computing-sciences'
FROM institutions WHERE slug = 'funaab';
INSERT OR IGNORE INTO faculties (id, institution_id, name, slug)
SELECT 'fac_funaab_college-of-engineering', id, 'College of Engineering', 'college-of-engineering'
FROM institutions WHERE slug = 'funaab';
INSERT OR IGNORE INTO faculties (id, institution_id, name, slug)
SELECT 'fac_funaab_college-of-entrepreneurial-and-development-studies', id, 'College of Entrepreneurial and Development Studies', 'college-of-entrepreneurial-and-development-studies'
FROM institutions WHERE slug = 'funaab';
INSERT OR IGNORE INTO faculties (id, institution_id, name, slug)
SELECT 'fac_funaab_college-of-environmental-resources-management', id, 'College of Environmental Resources Management', 'college-of-environmental-resources-management'
FROM institutions WHERE slug = 'funaab';
INSERT OR IGNORE INTO faculties (id, institution_id, name, slug)
SELECT 'fac_funaab_college-of-food-science-and-human-ecology', id, 'College of Food Science and Human Ecology', 'college-of-food-science-and-human-ecology'
FROM institutions WHERE slug = 'funaab';
INSERT OR IGNORE INTO faculties (id, institution_id, name, slug)
SELECT 'fac_funaab_college-of-physical-sciences', id, 'College of Physical Sciences', 'college-of-physical-sciences'
FROM institutions WHERE slug = 'funaab';
INSERT OR IGNORE INTO faculties (id, institution_id, name, slug)
SELECT 'fac_funaab_college-of-plant-science-and-crop-production', id, 'College of Plant Science and Crop Production', 'college-of-plant-science-and-crop-production'
FROM institutions WHERE slug = 'funaab';
INSERT OR IGNORE INTO faculties (id, institution_id, name, slug)
SELECT 'fac_funaab_college-of-veterinary-medicine', id, 'College of Veterinary Medicine', 'college-of-veterinary-medicine'
FROM institutions WHERE slug = 'funaab';

INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_agricultural-administration', i.id, f.id, 'Agricultural Administration', 'agricultural-administration'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-agricultural-management-and-rural-development'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_agricultural-economics-and-farm-management', i.id, f.id, 'Agricultural Economics and Farm Management', 'agricultural-economics-and-farm-management'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-agricultural-management-and-rural-development'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_agricultural-extension-and-rural-development', i.id, f.id, 'Agricultural Extension and Rural Development', 'agricultural-extension-and-rural-development'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-agricultural-management-and-rural-development'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_animal-breeding-and-genetics', i.id, f.id, 'Animal Breeding and Genetics', 'animal-breeding-and-genetics'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-animal-science-and-livestock-production'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_animal-nutrition', i.id, f.id, 'Animal Nutrition', 'animal-nutrition'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-animal-science-and-livestock-production'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_animal-physiology', i.id, f.id, 'Animal Physiology', 'animal-physiology'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-animal-science-and-livestock-production'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_animal-production-and-health', i.id, f.id, 'Animal Production and Health', 'animal-production-and-health'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-animal-science-and-livestock-production'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_pasture-and-range-management', i.id, f.id, 'Pasture and Range Management', 'pasture-and-range-management'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-animal-science-and-livestock-production'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_biochemistry', i.id, f.id, 'Biochemistry', 'biochemistry'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-biosciences'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_biotechnology', i.id, f.id, 'Biotechnology', 'biotechnology'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-biosciences'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_microbiology', i.id, f.id, 'Microbiology', 'microbiology'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-biosciences'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_public-health', i.id, f.id, 'Public Health', 'public-health'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-biosciences'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_pure-and-applied-botany', i.id, f.id, 'Pure and Applied Botany', 'pure-and-applied-botany'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-biosciences'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_pure-and-applied-zoology', i.id, f.id, 'Pure and Applied Zoology', 'pure-and-applied-zoology'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-biosciences'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_computer-science', i.id, f.id, 'Computer Science', 'computer-science'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-computing-sciences'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_software-engineering-and-information-systems', i.id, f.id, 'Software Engineering and Information Systems', 'software-engineering-and-information-systems'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-computing-sciences'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_information-technology-and-information-communication-technology', i.id, f.id, 'Information Technology and Information Communication Technology', 'information-technology-and-information-communication-technology'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-computing-sciences'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_cyber-security-and-data-science', i.id, f.id, 'Cyber Security and Data Science', 'cyber-security-and-data-science'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-computing-sciences'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_agricultural-and-bio-resources-engineering', i.id, f.id, 'Agricultural and Bio-Resources Engineering', 'agricultural-and-bio-resources-engineering'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-engineering'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_civil-engineering', i.id, f.id, 'Civil Engineering', 'civil-engineering'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-engineering'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_electrical-electronics-engineering', i.id, f.id, 'Electrical Electronics Engineering', 'electrical-electronics-engineering'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-engineering'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_mechanical-engineering', i.id, f.id, 'Mechanical Engineering', 'mechanical-engineering'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-engineering'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_mechatronics-engineering', i.id, f.id, 'Mechatronics Engineering', 'mechatronics-engineering'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-engineering'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_accounting', i.id, f.id, 'Accounting', 'accounting'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-entrepreneurial-and-development-studies'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_banking-and-finance', i.id, f.id, 'Banking and finance', 'banking-and-finance'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-entrepreneurial-and-development-studies'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_entrepreneurial-studies', i.id, f.id, 'Entrepreneurial Studies', 'entrepreneurial-studies'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-entrepreneurial-and-development-studies'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_library-and-information-science', i.id, f.id, 'Library and Information Science', 'library-and-information-science'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-entrepreneurial-and-development-studies'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_aquaculture-and-fisheries-management', i.id, f.id, 'Aquaculture and Fisheries Management', 'aquaculture-and-fisheries-management'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-environmental-resources-management'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_environmental-management-and-toxicology', i.id, f.id, 'Environmental Management and Toxicology', 'environmental-management-and-toxicology'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-environmental-resources-management'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_forestry-and-wildlife-management', i.id, f.id, 'Forestry and Wildlife Management', 'forestry-and-wildlife-management'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-environmental-resources-management'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_water-resources-management-and-agricultural-meteorology', i.id, f.id, 'Water Resources Management and Agricultural Meteorology', 'water-resources-management-and-agricultural-meteorology'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-environmental-resources-management'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_geology', i.id, f.id, 'Geology', 'geology'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-environmental-resources-management'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_food-science-and-technology', i.id, f.id, 'Food Science and Technology', 'food-science-and-technology'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-food-science-and-human-ecology'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_home-science-and-management', i.id, f.id, 'Home Science and Management', 'home-science-and-management'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-food-science-and-human-ecology'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_hospitality-and-tourism-management', i.id, f.id, 'Hospitality and Tourism Management', 'hospitality-and-tourism-management'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-food-science-and-human-ecology'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_nutrition-and-dietetics', i.id, f.id, 'Nutrition and Dietetics', 'nutrition-and-dietetics'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-food-science-and-human-ecology'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_chemistry', i.id, f.id, 'Chemistry', 'chemistry'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-physical-sciences'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_mathematics', i.id, f.id, 'Mathematics', 'mathematics'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-physical-sciences'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_physics', i.id, f.id, 'Physics', 'physics'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-physical-sciences'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_statistics', i.id, f.id, 'Statistics', 'statistics'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-physical-sciences'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_crop-protection', i.id, f.id, 'Crop Protection', 'crop-protection'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-plant-science-and-crop-production'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_horticulture', i.id, f.id, 'Horticulture', 'horticulture'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-plant-science-and-crop-production'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_plant-breeding-and-seed-technology', i.id, f.id, 'Plant Breeding and Seed Technology', 'plant-breeding-and-seed-technology'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-plant-science-and-crop-production'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_plant-physiology-and-crop-production', i.id, f.id, 'Plant Physiology and Crop Production', 'plant-physiology-and-crop-production'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-plant-science-and-crop-production'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_soil-science-and-land-management', i.id, f.id, 'Soil Science and Land Management', 'soil-science-and-land-management'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-plant-science-and-crop-production'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_veterinary-anatomy', i.id, f.id, 'Veterinary Anatomy', 'veterinary-anatomy'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-veterinary-medicine'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_veterinary-medicine', i.id, f.id, 'Veterinary Medicine', 'veterinary-medicine'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-veterinary-medicine'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_veterinary-microbiology', i.id, f.id, 'Veterinary Microbiology', 'veterinary-microbiology'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-veterinary-medicine'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_veterinary-parasitology-and-entomology', i.id, f.id, 'Veterinary Parasitology and Entomology', 'veterinary-parasitology-and-entomology'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-veterinary-medicine'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_veterinary-pathology', i.id, f.id, 'Veterinary Pathology', 'veterinary-pathology'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-veterinary-medicine'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_veterinary-pharmacology-and-toxicology', i.id, f.id, 'Veterinary Pharmacology and Toxicology', 'veterinary-pharmacology-and-toxicology'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-veterinary-medicine'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_veterinary-physiology-and-biochemistry', i.id, f.id, 'Veterinary Physiology and Biochemistry', 'veterinary-physiology-and-biochemistry'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-veterinary-medicine'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_veterinary-public-health-and-preventive-medicine', i.id, f.id, 'Veterinary Public Health and Preventive Medicine', 'veterinary-public-health-and-preventive-medicine'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-veterinary-medicine'
WHERE i.slug = 'funaab';
INSERT OR IGNORE INTO departments (id, institution_id, faculty_id, name, slug)
SELECT 'dep_funaab_veterinary-surgery-and-theriogenology', i.id, f.id, 'Veterinary Surgery and Theriogenology', 'veterinary-surgery-and-theriogenology'
FROM institutions i JOIN faculties f ON f.institution_id = i.id AND f.slug = 'college-of-veterinary-medicine'
WHERE i.slug = 'funaab';

INSERT OR IGNORE INTO academic_levels (id, institution_id, name, sort_order)
SELECT 'lvl_funaab_100', id, '100 Level', 1
FROM institutions WHERE slug = 'funaab';
INSERT OR IGNORE INTO academic_levels (id, institution_id, name, sort_order)
SELECT 'lvl_funaab_200', id, '200 Level', 2
FROM institutions WHERE slug = 'funaab';
INSERT OR IGNORE INTO academic_levels (id, institution_id, name, sort_order)
SELECT 'lvl_funaab_300', id, '300 Level', 3
FROM institutions WHERE slug = 'funaab';
INSERT OR IGNORE INTO academic_levels (id, institution_id, name, sort_order)
SELECT 'lvl_funaab_400', id, '400 Level', 4
FROM institutions WHERE slug = 'funaab';
INSERT OR IGNORE INTO academic_levels (id, institution_id, name, sort_order)
SELECT 'lvl_funaab_500', id, '500 Level', 5
FROM institutions WHERE slug = 'funaab';
INSERT OR IGNORE INTO academic_levels (id, institution_id, name, sort_order)
SELECT 'lvl_funaab_600', id, '600 Level', 6
FROM institutions WHERE slug = 'funaab';
