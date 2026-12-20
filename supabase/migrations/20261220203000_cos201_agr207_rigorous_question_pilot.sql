-- First source-grounded quality pilot for COS 201 and AGR 207.
-- Retired rows remain in the database for historical attempts; active CBT pools exclude them.
with new_questions as (
  insert into public.questions
    (course_id,question,options,correct_index,explanation,source_quote,source_material_id,ai_generated)
  values
  ((select id from public.courses where code='COS 201'),
   'A registration system must retrieve each student record by a unique ID rather than by a numeric position. Which Python collection is designed for this key-to-value lookup?',
   jsonb_build_array('List','Tuple','Dictionary','Set'),2,
   'A dictionary stores values under keys, so a student ID can be used to retrieve its associated record. Lists and tuples are primarily position-based; sets do not provide key-to-value lookup.',
   'Mapping Type: dict','db478a5b-d380-434a-a8fd-58f6c3005a86',false),
  ((select id from public.courses where code='COS 201'),
   'Evaluate the dictionary after this assignment: scores = {"midterm": 42, "final": 55, "midterm": 68}. What is (len(scores), scores["midterm"])?',
   jsonb_build_array('(3, 68)','(2, 68)','(2, 42)','(3, 42)'),1,
   'A dictionary retains one entry for each distinct key. The later value assigned to the repeated key "midterm" replaces 42 with 68, leaving two keys in the dictionary.',
   'Duplicate keys are not allowed, and a later value overwrites an earlier one.','23571f32-029b-4bac-b8bc-32a00f1d9978',false),
  ((select id from public.courses where code='COS 201'),
   'A program converts a measured temperature with int(-3.8). What value is assigned, and why?',
   jsonb_build_array('-4, because int() always rounds down','-3, because int() removes the fractional part toward zero','-3.8, because int() preserves decimal values','A ValueError, because negative floats cannot be converted'),1,
   'The int() constructor removes the fractional part rather than rounding to the nearest integer. For -3.8, truncation toward zero produces -3.',
   'int() constructs an integer from a float literal by removing all decimals.','db478a5b-d380-434a-a8fd-58f6c3005a86',false),
  ((select id from public.courses where code='COS 201'),
   'What value does Python produce for -7 // 2?',
   jsonb_build_array('-3','-3.5','-4','4'),2,
   'Floor division rounds the mathematical quotient down to the next whole number. Since -3.5 lies between -4 and -3, the floor is -4.',
   '#the floor division // rounds the result down to the nearest whole number','6691269c-0037-49f8-91a0-ff62e72d25c4',false),
  ((select id from public.courses where code='COS 201'),
   'Given course = "FUNAAB", what is the result of course[-1] + course[1:4]?',
   jsonb_build_array('ABUN','BUNA','BUNAA','FUNAA'),1,
   'The index -1 selects the final character, B. The slice [1:4] selects positions 1, 2 and 3, producing UNA. Concatenating them gives BUNA.',
   'Square brackets can be used to access elements of the string.','db478a5b-d380-434a-a8fd-58f6c3005a86',false),
  ((select id from public.courses where code='COS 201'),
   'A condition is evaluated with result = bool("0") and bool([]). What is the value of result?',
   jsonb_build_array('True','False','None','A TypeError is raised'),1,
   'The non-empty string "0" is truthy, while an empty list is falsy. True and False evaluates to False.',
   'The following will return False: bool(False) bool(None) bool(0) bool("") bool(()) bool([]) bool({})','db478a5b-d380-434a-a8fd-58f6c3005a86',false),
  ((select id from public.courses where code='COS 201'),
   'A receipt is built with price = 20, units = 59, and receipt = f"Total: {price * units}". What text is stored in receipt?',
   jsonb_build_array('Total: 20 * 59','Total: 1180','Total: 1180.00','Total: 79'),1,
   'An expression inside an f-string placeholder is evaluated before the result is inserted. The multiplication 20 × 59 equals 1180.',
   'Perform a math operation in the placeholder, and return the result: txt = f"The price is {20 * 59} dollars" print(txt)','db478a5b-d380-434a-a8fd-58f6c3005a86',false)
  returning id,question,source_material_id
), topic_map(question,topic_key) as (
  values
  ('A registration system must retrieve each student record by a unique ID rather than by a numeric position. Which Python collection is designed for this key-to-value lookup?','built-in-data-types'),
  ('A program converts a measured temperature with int(-3.8). What value is assigned, and why?','numeric-types-and-casting'),
  ('Given course = "FUNAAB", what is the result of course[-1] + course[1:4]?','string-operations'),
  ('A condition is evaluated with result = bool("0") and bool([]). What is the value of result?','boolean-values-and-operators'),
  ('A receipt is built with price = 20, units = 59, and receipt = f"Total: {price * units}". What text is stored in receipt?','string-operations')
)
insert into public.question_topics(question_id,material_id,topic_key)
select n.id,n.source_material_id::uuid,t.topic_key
from new_questions n join topic_map t on t.question=n.question
on conflict do nothing;

with new_questions as (
  insert into public.questions
    (course_id,question,options,correct_index,explanation,source_quote,source_material_id,ai_generated)
  values
  ((select id from public.courses where code='AGR 207'),
   'A seed lot is placed in a warm, moist seedbed, but the soil is saturated and poorly aerated. Which essential condition is most likely limiting radicle emergence?',
   jsonb_build_array('Water','Oxygen','Warmth','Light'),1,
   'The notes identify water, oxygen and warmth as the conditions that trigger germination. In saturated, poorly aerated soil, oxygen availability is the missing requirement most likely to restrict germination.',
   'Triggered by water, oxygen, and warmth, the seed absorbs moisture (imbibition), pushes out the primary root (radicle) to anchor down, and sends a shoot upward','3676a469-fe93-4b7f-8a97-dd7ac0d3eca3',false),
  ((select id from public.courses where code='AGR 207'),
   'A fruit has completed rapid cell expansion. Its colour, texture, aroma and taste are now changing as it reaches full maturity. Which developmental phase is being observed?',
   jsonb_build_array('Ripening','Cell division','Seed dormancy','Germination'),0,
   'Ripening is the phase in which fruits and seeds reach full maturity and undergo changes in colour, texture, aroma and taste as cell expansion finishes.',
   'Ripening: Fruits and seeds reach full maturity, shifting in color, texture, aroma, and taste as cell expansion finishes','3676a469-fe93-4b7f-8a97-dd7ac0d3eca3',false),
  ((select id from public.courses where code='AGR 207'),
   'A crop treatment changes the rates of cell division, stem elongation and branch formation. Which regulatory system most directly coordinates these growth responses?',
   jsonb_build_array('Plant hormones such as auxins, gibberellins and cytokinins','Water supply alone','Seed-coat protection','Soil texture and drainage'),0,
   'Auxins, gibberellins and cytokinins are plant hormones. The notes identify them as chemical messengers that regulate cell division, elongation and branching.',
   'Plant Hormones: Chemical messengers—including auxins, gibberellins, and cytokinins—regulate cell division, elongation, and branching','3676a469-fe93-4b7f-8a97-dd7ac0d3eca3',false),
  ((select id from public.courses where code='AGR 207'),
   'A seed-processing line has completed drying and cleaning. According to the sequence in the notes, which operation should follow before the seeds are packaged?',
   jsonb_build_array('Packaging','Grading','Germination','Harvesting'),1,
   'The stated sequence is drying, cleaning, grading and packaging. Grading therefore follows cleaning and precedes packaging.',
   'Seed processing transform raw seed in reliable planting material through drying, cleaning, grading and packaging.','ac135bc0-f524-4a00-8392-cd6e414c3928',false),
  ((select id from public.courses where code='AGR 207'),
   'A farmer plans to introduce a crop from another region. Before large-scale planting, which combination should be assessed to determine whether the crop is suited to the new location?',
   jsonb_build_array('Temperature and rainfall, soil conditions, and day length','Only market price and farm size','Only seed colour and mature plant height','Only machinery availability and labour cost'),0,
   'The notes identify climatic factors (temperature and rainfall), soil factors and day length as determinants of crop introduction. These must be assessed together before scaling up.',
   'What determine introduction in crops 1. Climatic factors: temperature, rainfall. 2. Soil factor: soil, soil factor, tillage. 3. Day length: some plant for balance in day length.','ac135bc0-f524-4a00-8392-cd6e414c3928',false),
  ((select id from public.courses where code='AGR 207'),
   'In a field trial, plants with damaged leaves show reduced photosynthesis and gas exchange. Which plant organ has been directly impaired?',
   jsonb_build_array('Root','Flower','Leaf','Stem'),2,
   'Leaves carry out photosynthesis and gas exchange. Damage to the leaf therefore directly affects both functions.',
   'Leaf For Photosynthesis and gas exchange Example. Amarath and fluted pumpkins leaves.','b251284c-2ccc-45da-b27a-c59dd337bd13',false),
  ((select id from public.courses where code='AGR 207'),
   'A demonstration farm compares growing plants in a nutrient solution, delivering nutrients as a mist to exposed roots, and integrating fish production with plant cultivation. Which set names the three controlled-environment methods listed in the notes?',
   jsonb_build_array('Hydroponics, aeroponics and aquaponics','Monocropping, mixed cropping and relay cropping','Tillage, harrowing and ridging','Pastoralism, ranching and transhumance'),0,
   'The source lists hydroponics, aeroponics and aquaponics together as methods associated with growing crops in a controlled environment.',
   'What is the term for the process of growing crops in a controlled environment? A) Hydroponics B) Aeroponics C) Aquaponics D) All of the above','f7f67cc3-e08b-4b3f-82df-60b44fb425c8',false)
  returning id,question,source_material_id
), topic_map(question,topic_key) as (
  values
  ('A seed lot is placed in a warm, moist seedbed, but the soil is saturated and poorly aerated. Which essential condition is most likely limiting radicle emergence?','seed-dormancy-and-germination'),
  ('A fruit has completed rapid cell expansion. Its colour, texture, aroma and taste are now changing as it reaches full maturity. Which developmental phase is being observed?','ripening-and-senescence'),
  ('A crop treatment changes the rates of cell division, stem elongation and branch formation. Which regulatory system most directly coordinates these growth responses?','requirements-for-plant-growth'),
  ('A seed-processing line has completed drying and cleaning. According to the sequence in the notes, which operation should follow before the seeds are packaged?','seed-management-practices'),
  ('A farmer plans to introduce a crop from another region. Before large-scale planting, which combination should be assessed to determine whether the crop is suited to the new location?','temperate-climate-zones-and-crop-introduction'),
  ('In a field trial, plants with damaged leaves show reduced photosynthesis and gas exchange. Which plant organ has been directly impaired?','plant-organs-and-agronomic-roles')
)
insert into public.question_topics(question_id,material_id,topic_key)
select n.id,n.source_material_id::uuid,t.topic_key
from new_questions n join topic_map t on t.question=n.question
on conflict do nothing;

update public.questions
set is_active=false,retired_at=now(),
    retirement_reason='Replaced by applied, source-grounded question variants; original record retained for historical attempts.'
where id in (
 '73ce78e8-63e4-42bd-aebd-ebfe46e45307','4a37aa20-7d9c-41d7-823d-e76a834ecd6e',
 'b697c425-64cc-4d63-99e9-68f077c6f873','1ebc9ec5-a59a-4892-9313-5aa95dc4dc1b',
 '977b6e22-96c9-4a0a-ba78-c1f75a6251c6','1aa7a877-fa58-48fc-99a1-d628a8d5009b',
 'ef9f93b1-725f-496e-b92a-4e777c92b522','0a6f8442-3c90-407a-bd56-47751c6be1b9',
 '6fe32e41-f4b1-404b-86a8-716b647554dc','0b246b90-5fbb-45f1-932e-a549a9607d5e',
 '8d27c6ef-66a6-4109-8550-687998c47d7b','4d9e986b-daae-4601-828f-8f6a389ad139',
 'dca2ccf5-1ecd-4dca-958a-7d56faed17b3','d7d5f0bb-063a-4616-9248-3e2a02f0c6a2',
 '9acf523a-a27c-44a2-8145-d3512caeb3bc'
)
and is_active=true;
