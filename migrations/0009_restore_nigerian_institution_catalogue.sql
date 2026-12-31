-- Restore the Nigerian institution catalogue embedded in auth.html/signup.html/login.html.
-- Source list: 224 universities, 91 polytechnics, 62 colleges (compiled from public NUC/NBTE/NCCE lists).
-- Idempotent upsert by canonical slug. Existing institution IDs, names and status are preserved.
ALTER TABLE institutions ADD COLUMN institution_type TEXT;
ALTER TABLE institutions ADD COLUMN ownership TEXT;
ALTER TABLE institutions ADD COLUMN state TEXT;

INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_abdulkadir-kure-university-minna','Abdulkadir Kure University, Minna','abdulkadir-kure-university-minna','active','university','S','Niger')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_abia-state-university-uturu','Abia State University, Uturu','abia-state-university-uturu','active','university','S','Abia')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_abubakar-tafawa-balewa-university-bauchi','Abubakar Tafawa Balewa University, Bauchi','abubakar-tafawa-balewa-university-bauchi','active','university','F','Bauchi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_achievers-university-owo','Achievers University, Owo','achievers-university-owo','active','university','P','Ondo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_adamawa-state-university-mubi','Adamawa State University, Mubi','adamawa-state-university-mubi','active','university','S','Adamawa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_adekunle-ajasin-university-akungba-akoko','Adekunle Ajasin University, Akungba-Akoko','adekunle-ajasin-university-akungba-akoko','active','university','S','Ondo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_adeleke-university-ede','Adeleke University, Ede','adeleke-university-ede','active','university','P','Osun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_adeyemi-federal-university-of-education-ondo','Adeyemi Federal University of Education, Ondo','adeyemi-federal-university-of-education-ondo','active','university','F','Ondo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_admiralty-university-of-nigeria-ibusa','Admiralty University of Nigeria, Ibusa','admiralty-university-of-nigeria-ibusa','active','university','P','Delta')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_afe-babalola-university-ado-ekiti','Afe Babalola University, Ado-Ekiti','afe-babalola-university-ado-ekiti','active','university','P','Ekiti')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_african-university-of-science-and-technology-abuja','African University of Science and Technology, Abuja','african-university-of-science-and-technology-abuja','active','university','P','FCT')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_ahmadu-bello-university-zaria','Ahmadu Bello University, Zaria','ahmadu-bello-university-zaria','active','university','F','Kaduna')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_ahman-pategi-university-patigi','Ahman Pategi University, Patigi','ahman-pategi-university-patigi','active','university','P','Kwara')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_ajayi-crowther-university-oyo','Ajayi Crowther University, Oyo','ajayi-crowther-university-oyo','active','university','P','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_akwa-ibom-state-university-ikot-akpaden','Akwa Ibom State University, Ikot Akpaden','akwa-ibom-state-university-ikot-akpaden','active','university','S','Akwa Ibom')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_al-hikmah-university-ilorin','Al-Hikmah University, Ilorin','al-hikmah-university-ilorin','active','university','P','Kwara')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_al-istiqamah-university-sumaila','Al-Istiqamah University, Sumaila','al-istiqamah-university-sumaila','active','university','P','Kano')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_al-qalam-university-katsina','Al-Qalam University, Katsina','al-qalam-university-katsina','active','university','P','Katsina')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_alex-ekwueme-federal-university-ndufu-alike','Alex Ekwueme Federal University, Ndufu-Alike','alex-ekwueme-federal-university-ndufu-alike','active','university','F','Ebonyi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_aliko-dangote-university-of-science-and-technology-wudil','Aliko Dangote University of Science and Technology, Wudil','aliko-dangote-university-of-science-and-technology-wudil','active','university','S','Kano')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_alvan-ikoku-federal-university-of-education-owerri','Alvan Ikoku Federal University of Education, Owerri','alvan-ikoku-federal-university-of-education-owerri','active','university','F','Imo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_ambrose-alli-university-ekpoma','Ambrose Alli University, Ekpoma','ambrose-alli-university-ekpoma','active','university','S','Edo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_american-university-of-nigeria-yola','American University of Nigeria, Yola','american-university-of-nigeria-yola','active','university','P','Adamawa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_anan-university-kwall','Anan University, Kwall','anan-university-kwall','active','university','P','Plateau')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_anchor-university-lagos','Anchor University, Lagos','anchor-university-lagos','active','university','P','Lagos')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_arthur-jarvis-university-akpabuyo','Arthur Jarvis University, Akpabuyo','arthur-jarvis-university-akpabuyo','active','university','P','Cross River')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_atiba-university-oyo','Atiba University, Oyo','atiba-university-oyo','active','university','P','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_augustine-university-ilara-epe','Augustine University, Ilara-Epe','augustine-university-ilara-epe','active','university','P','Lagos')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_ave-maria-university-piyanko','Ave Maria University, Piyanko','ave-maria-university-piyanko','active','university','P','Nasarawa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_baba-ahmed-university-kano','Baba Ahmed University, Kano','baba-ahmed-university-kano','active','university','P','Kano')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_babcock-university-ilishan-remo','Babcock University, Ilishan-Remo','babcock-university-ilishan-remo','active','university','P','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_bamidele-olumilua-university-of-education-science-and-technology-ikere-ekiti','Bamidele Olumilua University of Education, Science and Technology, Ikere-Ekiti','bamidele-olumilua-university-of-education-science-and-technology-ikere-ekiti','active','university','S','Ekiti')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_bauchi-state-university-gadau','Bauchi State University, Gadau','bauchi-state-university-gadau','active','university','S','Bauchi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_bayelsa-medical-university-yenagoa','Bayelsa Medical University, Yenagoa','bayelsa-medical-university-yenagoa','active','university','S','Bayelsa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_bayero-university-kano','Bayero University, Kano','bayero-university-kano','active','university','F','Kano')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_baze-university-abuja','Baze University, Abuja','baze-university-abuja','active','university','P','FCT')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_bells-university-of-technology-ota','Bells University of Technology, Ota','bells-university-of-technology-ota','active','university','P','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_benson-idahosa-university-benin-city','Benson Idahosa University, Benin City','benson-idahosa-university-benin-city','active','university','P','Edo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_benue-state-university-makurdi','Benue State University, Makurdi','benue-state-university-makurdi','active','university','S','Benue')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_bingham-university-karu','Bingham University, Karu','bingham-university-karu','active','university','P','Nasarawa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_borno-state-university-maiduguri','Borno State University, Maiduguri','borno-state-university-maiduguri','active','university','S','Borno')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_bowen-university-iwo','Bowen University, Iwo','bowen-university-iwo','active','university','P','Osun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_caleb-university-imota','Caleb University, Imota','caleb-university-imota','active','university','P','Lagos')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_capital-city-university-kano','Capital City University, Kano','capital-city-university-kano','active','university','S','Kano')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_chrisland-university-abeokuta','Chrisland University, Abeokuta','chrisland-university-abeokuta','active','university','P','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_christopher-university-mowe','Christopher University, Mowe','christopher-university-mowe','active','university','P','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_chukwuemeka-odumegwu-ojukwu-university-uli','Chukwuemeka Odumegwu Ojukwu University, Uli','chukwuemeka-odumegwu-ojukwu-university-uli','active','university','S','Anambra')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_clifford-university-owerrinta','Clifford University, Owerrinta','clifford-university-owerrinta','active','university','P','Abia')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_coal-city-university-enugu','Coal City University, Enugu','coal-city-university-enugu','active','university','P','Enugu')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_confluence-university-of-science-and-technology-osara','Confluence University of Science and Technology, Osara','confluence-university-of-science-and-technology-osara','active','university','S','Kogi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_covenant-university-ota','Covenant University, Ota','covenant-university-ota','active','university','P','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_crawford-university-igbesa','Crawford University, Igbesa','crawford-university-igbesa','active','university','P','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_crescent-university-abeokuta','Crescent University, Abeokuta','crescent-university-abeokuta','active','university','P','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_cross-river-university-of-technology-calabar','Cross River University of Technology, Calabar','cross-river-university-of-technology-calabar','active','university','S','Cross River')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_crown-hill-university-eiyenkorin','Crown-Hill University, Eiyenkorin','crown-hill-university-eiyenkorin','active','university','P','Kwara')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_delta-state-university-of-science-and-technology-ozoro','Delta State University of Science and Technology, Ozoro','delta-state-university-of-science-and-technology-ozoro','active','university','S','Delta')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_delta-state-university-abraka','Delta State University, Abraka','delta-state-university-abraka','active','university','S','Delta')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_dennis-osadebay-university-asaba','Dennis Osadebay University, Asaba','dennis-osadebay-university-asaba','active','university','S','Delta')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_dominican-university-ibadan','Dominican University, Ibadan','dominican-university-ibadan','active','university','P','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_dominion-university-ibadan','Dominion University, Ibadan','dominion-university-ibadan','active','university','P','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_eastern-palm-university-ogboko','Eastern Palm University, Ogboko','eastern-palm-university-ogboko','active','university','P','Imo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_ebonyi-state-university-abakaliki','Ebonyi State University, Abakaliki','ebonyi-state-university-abakaliki','active','university','S','Ebonyi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_edo-state-university-uzairue','Edo State University, Uzairue','edo-state-university-uzairue','active','university','S','Edo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_edwin-clark-university-kiagbodo','Edwin Clark University, Kiagbodo','edwin-clark-university-kiagbodo','active','university','P','Delta')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_ekiti-state-university-ado-ekiti','Ekiti State University, Ado-Ekiti','ekiti-state-university-ado-ekiti','active','university','S','Ekiti')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_eko-university-of-medical-and-health-sciences-ijanikin','Eko University of Medical and Health Sciences, Ijanikin','eko-university-of-medical-and-health-sciences-ijanikin','active','university','P','Lagos')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_el-amin-university-minna','El-Amin University, Minna','el-amin-university-minna','active','university','P','Niger')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_elizade-university-ilara-mokin','Elizade University, Ilara-Mokin','elizade-university-ilara-mokin','active','university','P','Ondo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_emmanuel-alayande-university-of-education-oyo','Emmanuel Alayande University of Education, Oyo','emmanuel-alayande-university-of-education-oyo','active','university','S','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_enugu-state-university-of-science-and-technology-enugu','Enugu State University of Science and Technology, Enugu','enugu-state-university-of-science-and-technology-enugu','active','university','S','Enugu')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_evangel-university-akaeze','Evangel University, Akaeze','evangel-university-akaeze','active','university','P','Ebonyi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-of-agriculture-and-development-studies-iragbiji','Federal University of Agriculture and Development Studies, Iragbiji','federal-university-of-agriculture-and-development-studies-iragbiji','active','university','F','Osun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_funaab','Federal University of Agriculture, Abeokuta','funaab','active','university','F','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-of-agriculture-zuru','Federal University of Agriculture, Zuru','federal-university-of-agriculture-zuru','active','university','F','Kebbi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-of-applied-sciences-kachia','Federal University of Applied Sciences, Kachia','federal-university-of-applied-sciences-kachia','active','university','F','Kaduna')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-of-education-kontagora','Federal University of Education, Kontagora','federal-university-of-education-kontagora','active','university','F','Niger')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-of-education-pankshin','Federal University of Education, Pankshin','federal-university-of-education-pankshin','active','university','F','Plateau')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-of-education-zaria','Federal University of Education, Zaria','federal-university-of-education-zaria','active','university','F','Kaduna')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-of-environment-and-technology-ogoni','Federal University of Environment and Technology, Ogoni','federal-university-of-environment-and-technology-ogoni','active','university','F','Rivers')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-of-health-sciences-azare','Federal University of Health Sciences, Azare','federal-university-of-health-sciences-azare','active','university','F','Bauchi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-of-health-sciences-ila-orangun','Federal University of Health Sciences, Ila-Orangun','federal-university-of-health-sciences-ila-orangun','active','university','F','Osun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-of-health-sciences-otukpo','Federal University of Health Sciences, Otukpo','federal-university-of-health-sciences-otukpo','active','university','F','Benue')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-of-petroleum-resources-effurun','Federal University of Petroleum Resources, Effurun','federal-university-of-petroleum-resources-effurun','active','university','F','Delta')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-of-technology-akure','Federal University of Technology, Akure','federal-university-of-technology-akure','active','university','F','Ondo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-of-technology-babura','Federal University of Technology, Babura','federal-university-of-technology-babura','active','university','F','Jigawa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-of-technology-ikot-abasi','Federal University of Technology, Ikot Abasi','federal-university-of-technology-ikot-abasi','active','university','F','Akwa Ibom')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-of-technology-minna','Federal University of Technology, Minna','federal-university-of-technology-minna','active','university','F','Niger')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-of-technology-owerri','Federal University of Technology, Owerri','federal-university-of-technology-owerri','active','university','F','Imo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-of-transportation-daura','Federal University of Transportation, Daura','federal-university-of-transportation-daura','active','university','F','Katsina')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-birnin-kebbi','Federal University, Birnin Kebbi','federal-university-birnin-kebbi','active','university','F','Kebbi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-dutse','Federal University, Dutse','federal-university-dutse','active','university','F','Jigawa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-dutsin-ma','Federal University, Dutsin-Ma','federal-university-dutsin-ma','active','university','F','Katsina')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-gashua','Federal University, Gashua','federal-university-gashua','active','university','F','Yobe')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-gusau','Federal University, Gusau','federal-university-gusau','active','university','F','Zamfara')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-kashere','Federal University, Kashere','federal-university-kashere','active','university','F','Gombe')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-lafia','Federal University, Lafia','federal-university-lafia','active','university','F','Nasarawa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-lokoja','Federal University, Lokoja','federal-university-lokoja','active','university','F','Kogi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-otuoke','Federal University, Otuoke','federal-university-otuoke','active','university','F','Bayelsa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-oye-ekiti','Federal University, Oye-Ekiti','federal-university-oye-ekiti','active','university','F','Ekiti')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-university-wukari','Federal University, Wukari','federal-university-wukari','active','university','F','Taraba')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_first-technical-university-ibadan','First Technical University, Ibadan','first-technical-university-ibadan','active','university','S','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_fountain-university-osogbo','Fountain University, Osogbo','fountain-university-osogbo','active','university','P','Osun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_glorious-vision-university-ogwa','Glorious Vision University, Ogwa','glorious-vision-university-ogwa','active','university','P','Edo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_godfrey-okoye-university-enugu','Godfrey Okoye University, Enugu','godfrey-okoye-university-enugu','active','university','P','Enugu')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_gombe-state-university-of-science-and-technology-kumo','Gombe State University of Science and Technology, Kumo','gombe-state-university-of-science-and-technology-kumo','active','university','S','Gombe')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_gombe-state-university-gombe','Gombe State University, Gombe','gombe-state-university-gombe','active','university','S','Gombe')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_greenfield-university-kasarami','Greenfield University, Kasarami','greenfield-university-kasarami','active','university','P','Kaduna')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_gregory-university-uturu','Gregory University, Uturu','gregory-university-uturu','active','university','P','Abia')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_hallmark-university-ijebu-itele','Hallmark University, Ijebu-Itele','hallmark-university-ijebu-itele','active','university','P','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_hezekiah-university-umudi','Hezekiah University, Umudi','hezekiah-university-umudi','active','university','P','Imo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_ibrahim-badamasi-babangida-university-lapai','Ibrahim Badamasi Babangida University, Lapai','ibrahim-badamasi-babangida-university-lapai','active','university','S','Niger')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_igbinedion-university-okada','Igbinedion University, Okada','igbinedion-university-okada','active','university','P','Edo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_ignatius-ajuru-university-of-education-port-harcourt','Ignatius Ajuru University of Education, Port Harcourt','ignatius-ajuru-university-of-education-port-harcourt','active','university','S','Rivers')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_imo-state-university-owerri','Imo State University, Owerri','imo-state-university-owerri','active','university','S','Imo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_james-hope-university-lagos','James Hope University, Lagos','james-hope-university-lagos','active','university','P','Lagos')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_joseph-ayo-babalola-university-ikeji-arakeji','Joseph Ayo Babalola University, Ikeji-Arakeji','joseph-ayo-babalola-university-ikeji-arakeji','active','university','P','Osun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_joseph-sarwuan-tarka-university-makurdi','Joseph Sarwuan Tarka University, Makurdi','joseph-sarwuan-tarka-university-makurdi','active','university','F','Benue')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_kaduna-state-university-kaduna','Kaduna State University, Kaduna','kaduna-state-university-kaduna','active','university','S','Kaduna')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_karl-kumm-university-vom','Karl-Kumm University, Vom','karl-kumm-university-vom','active','university','P','Plateau')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_kebbi-state-university-of-science-and-technology-aliero','Kebbi State University of Science and Technology, Aliero','kebbi-state-university-of-science-and-technology-aliero','active','university','S','Kebbi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_khadija-university-majia','Khadija University, Majia','khadija-university-majia','active','university','P','Jigawa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_kings-university-odeomu','Kings University, Odeomu','kings-university-odeomu','active','university','P','Osun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_kola-daisi-university-ibadan','Kola Daisi University, Ibadan','kola-daisi-university-ibadan','active','university','P','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_kwara-state-university-malete','Kwara State University, Malete','kwara-state-university-malete','active','university','S','Kwara')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_kwararafa-university-wukari','Kwararafa University, Wukari','kwararafa-university-wukari','active','university','P','Taraba')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_ladoke-akintola-university-of-technology-ogbomoso','Ladoke Akintola University of Technology, Ogbomoso','ladoke-akintola-university-of-technology-ogbomoso','active','university','S','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_lagos-state-university-of-education-oto-ijanikin','Lagos State University of Education, Oto-Ijanikin','lagos-state-university-of-education-oto-ijanikin','active','university','S','Lagos')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_lagos-state-university-of-science-and-technology-ikorodu','Lagos State University of Science and Technology, Ikorodu','lagos-state-university-of-science-and-technology-ikorodu','active','university','S','Lagos')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_lagos-state-university-ojo','Lagos State University, Ojo','lagos-state-university-ojo','active','university','S','Lagos')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_landmark-university-omu-aran','Landmark University, Omu-Aran','landmark-university-omu-aran','active','university','P','Kwara')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_lead-city-university-ibadan','Lead City University, Ibadan','lead-city-university-ibadan','active','university','P','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_legacy-university-okija','Legacy University, Okija','legacy-university-okija','active','university','P','Anambra')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_lux-mundi-university-umuahia','Lux Mundi University, Umuahia','lux-mundi-university-umuahia','active','university','P','Abia')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_madonna-university-okija','Madonna University, Okija','madonna-university-okija','active','university','P','Anambra')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_maranatha-university-lagos','Maranatha University, Lagos','maranatha-university-lagos','active','university','P','Lagos')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_margaret-lawrence-university-umunya','Margaret Lawrence University, Umunya','margaret-lawrence-university-umunya','active','university','P','Delta')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_mcpherson-university-seriki-sotayo','McPherson University, Seriki Sotayo','mcpherson-university-seriki-sotayo','active','university','P','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_michael-okpara-university-of-agriculture-umudike','Michael Okpara University of Agriculture, Umudike','michael-okpara-university-of-agriculture-umudike','active','university','F','Abia')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_micheal-and-cecilia-ibru-university-agbarha-otor','Micheal and Cecilia Ibru University, Agbarha-Otor','micheal-and-cecilia-ibru-university-agbarha-otor','active','university','P','Delta')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_modibbo-adama-university-yola','Modibbo Adama University, Yola','modibbo-adama-university-yola','active','university','F','Adamawa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_moshood-abiola-university-of-science-and-technology-abeokuta','Moshood Abiola University of Science and Technology, Abeokuta','moshood-abiola-university-of-science-and-technology-abeokuta','active','university','S','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_mountain-top-university-prayer-city','Mountain Top University, Prayer City','mountain-top-university-prayer-city','active','university','P','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_mudiame-university-irrua','Mudiame University, Irrua','mudiame-university-irrua','active','university','P','Edo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_muhammad-kamalud-deen-university-ilorin','Muhammad Kamalud-Deen University, Ilorin','muhammad-kamalud-deen-university-ilorin','active','university','P','Kwara')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_nasarawa-state-university-keffi','Nasarawa State University, Keffi','nasarawa-state-university-keffi','active','university','S','Nasarawa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_national-open-university-of-nigeria','National Open University of Nigeria','national-open-university-of-nigeria','active','university','F','FCT')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_newgate-university-minna','Newgate University, Minna','newgate-university-minna','active','university','P','Niger')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_niger-delta-university-wilberforce-island','Niger Delta University, Wilberforce Island','niger-delta-university-wilberforce-island','active','university','S','Bayelsa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_nigeria-police-academy-wudil','Nigeria Police Academy, Wudil','nigeria-police-academy-wudil','active','university','F','Kano')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_nigerian-army-university-biu','Nigerian Army University, Biu','nigerian-army-university-biu','active','university','F','Borno')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_nigerian-british-university-asa','Nigerian British University, Asa','nigerian-british-university-asa','active','university','P','Abia')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_nigerian-defence-academy-kaduna','Nigerian Defence Academy, Kaduna','nigerian-defence-academy-kaduna','active','university','F','Kaduna')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_nigerian-maritime-university-okerenkoko','Nigerian Maritime University, Okerenkoko','nigerian-maritime-university-okerenkoko','active','university','F','Delta')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_nigerian-turkish-nile-university-abuja','Nigerian Turkish Nile University, Abuja','nigerian-turkish-nile-university-abuja','active','university','P','FCT')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_nile-university-of-nigeria-abuja','Nile University of Nigeria, Abuja','nile-university-of-nigeria-abuja','active','university','P','FCT')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_nnamdi-azikiwe-university-awka','Nnamdi Azikiwe University, Awka','nnamdi-azikiwe-university-awka','active','university','F','Anambra')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_nok-university-kachia','Nok University, Kachia','nok-university-kachia','active','university','P','Kaduna')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_novena-university-ogume','Novena University, Ogume','novena-university-ogume','active','university','P','Delta')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_obafemi-awolowo-university-ile-ife','Obafemi Awolowo University, Ile-Ife','obafemi-awolowo-university-ile-ife','active','university','F','Osun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_obong-university-obong-ntak','Obong University, Obong Ntak','obong-university-obong-ntak','active','university','P','Akwa Ibom')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_oduduwa-university-ipetumodu','Oduduwa University, Ipetumodu','oduduwa-university-ipetumodu','active','university','P','Osun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_ojaja-university-eiyenkorin','Ojaja University, Eiyenkorin','ojaja-university-eiyenkorin','active','university','P','Kwara')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_olabisi-onabanjo-university-ago-iwoye','Olabisi Onabanjo University, Ago-Iwoye','olabisi-onabanjo-university-ago-iwoye','active','university','S','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_olusegun-agagu-university-of-science-and-technology-okitipupa','Olusegun Agagu University of Science and Technology, Okitipupa','olusegun-agagu-university-of-science-and-technology-okitipupa','active','university','S','Ondo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_osun-state-university-osogbo','Osun State University, Osogbo','osun-state-university-osogbo','active','university','S','Osun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_oyo-state-technical-university-ibadan','Oyo State Technical University, Ibadan','oyo-state-technical-university-ibadan','active','university','S','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_pan-atlantic-university-lagos','Pan-Atlantic University, Lagos','pan-atlantic-university-lagos','active','university','P','Lagos')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_paul-university-awka','Paul University, Awka','paul-university-awka','active','university','P','Anambra')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_pen-resource-university-gombe','Pen Resource University, Gombe','pen-resource-university-gombe','active','university','P','Gombe')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_peter-university-achina-onneh','Peter University, Achina-Onneh','peter-university-achina-onneh','active','university','P','Anambra')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_phoenix-university-agwada','Phoenix University, Agwada','phoenix-university-agwada','active','university','P','Nasarawa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_plateau-state-university-bokkos','Plateau State University, Bokkos','plateau-state-university-bokkos','active','university','S','Plateau')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_precious-cornerstone-university-ibadan','Precious Cornerstone University, Ibadan','precious-cornerstone-university-ibadan','active','university','P','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_prince-abubakar-audu-university-anyigba','Prince Abubakar Audu University, Anyigba','prince-abubakar-audu-university-anyigba','active','university','S','Kogi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_redeemer-s-university-ede','Redeemer''s University, Ede','redeemer-s-university-ede','active','university','P','Osun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_renaissance-university-ugbawka','Renaissance University, Ugbawka','renaissance-university-ugbawka','active','university','P','Enugu')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_rhema-university-obeama-asa','Rhema University, Obeama-Asa','rhema-university-obeama-asa','active','university','P','Abia')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_ritman-university-ikot-ekpene','Ritman University, Ikot Ekpene','ritman-university-ikot-ekpene','active','university','P','Akwa Ibom')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_rivers-state-university-port-harcourt','Rivers State University, Port Harcourt','rivers-state-university-port-harcourt','active','university','S','Rivers')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_sa-adatu-rimi-university-of-education-kumbotso','Sa''adatu Rimi University of Education, Kumbotso','sa-adatu-rimi-university-of-education-kumbotso','active','university','S','Kano')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_salem-university-lokoja','Salem University, Lokoja','salem-university-lokoja','active','university','P','Kogi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_samuel-adegboyega-university-ogwa','Samuel Adegboyega University, Ogwa','samuel-adegboyega-university-ogwa','active','university','P','Edo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_skyline-university-nigeria-kano','Skyline University Nigeria, Kano','skyline-university-nigeria-kano','active','university','P','Kano')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_sokoto-state-university-sokoto','Sokoto State University, Sokoto','sokoto-state-university-sokoto','active','university','S','Sokoto')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_southwestern-university-okun-owa','Southwestern University, Okun-Owa','southwestern-university-okun-owa','active','university','P','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_spiritan-university-nneochi','Spiritan University, Nneochi','spiritan-university-nneochi','active','university','P','Abia')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_sule-lamido-university-kafin-hausa','Sule Lamido University, Kafin Hausa','sule-lamido-university-kafin-hausa','active','university','S','Jigawa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_summit-university-offa','Summit University, Offa','summit-university-offa','active','university','P','Kwara')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_tai-solarin-federal-university-of-education-ijebu-ode','Tai Solarin Federal University of Education, Ijebu-Ode','tai-solarin-federal-university-of-education-ijebu-ode','active','university','F','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_tai-solarin-university-of-education-ijagun','Tai Solarin University of Education, Ijagun','tai-solarin-university-of-education-ijagun','active','university','S','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_tansian-university-umunya','Tansian University, Umunya','tansian-university-umunya','active','university','P','Anambra')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_taraba-state-university-jalingo','Taraba State University, Jalingo','taraba-state-university-jalingo','active','university','S','Taraba')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_thomas-adewumi-university-oko-irese','Thomas Adewumi University, Oko-Irese','thomas-adewumi-university-oko-irese','active','university','P','Kwara')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_topfaith-university-mkpatak','Topfaith University, Mkpatak','topfaith-university-mkpatak','active','university','P','Akwa Ibom')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_trinity-university-yaba','Trinity University, Yaba','trinity-university-yaba','active','university','P','Lagos')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_umaru-musa-yar-adua-university-katsina','Umaru Musa Yar''adua University, Katsina','umaru-musa-yar-adua-university-katsina','active','university','S','Katsina')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_university-of-abuja','University of Abuja','university-of-abuja','active','university','F','FCT')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_university-of-africa-toru-orua','University of Africa, Toru-Orua','university-of-africa-toru-orua','active','university','S','Bayelsa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_university-of-agriculture-and-environmental-sciences-umuagwo','University of Agriculture and Environmental Sciences, Umuagwo','university-of-agriculture-and-environmental-sciences-umuagwo','active','university','F','Imo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_university-of-benin','University of Benin','university-of-benin','active','university','F','Edo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_university-of-calabar','University of Calabar','university-of-calabar','active','university','F','Cross River')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_university-of-cross-river-state-calabar','University of Cross River State, Calabar','university-of-cross-river-state-calabar','active','university','S','Cross River')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_university-of-delta-agbor','University of Delta, Agbor','university-of-delta-agbor','active','university','S','Delta')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_university-of-ibadan','University of Ibadan','university-of-ibadan','active','university','F','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_university-of-ilorin','University of Ilorin','university-of-ilorin','active','university','F','Kwara')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_university-of-jos','University of Jos','university-of-jos','active','university','F','Plateau')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_university-of-lagos','University of Lagos','university-of-lagos','active','university','F','Lagos')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_university-of-maiduguri','University of Maiduguri','university-of-maiduguri','active','university','F','Borno')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_university-of-medical-sciences-ondo','University of Medical Sciences, Ondo','university-of-medical-sciences-ondo','active','university','S','Ondo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_university-of-mkar-mkar','University of Mkar, Mkar','university-of-mkar-mkar','active','university','P','Benue')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_university-of-nigeria-nsukka','University of Nigeria, Nsukka','university-of-nigeria-nsukka','active','university','F','Enugu')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_university-of-port-harcourt','University of Port Harcourt','university-of-port-harcourt','active','university','F','Rivers')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_university-of-uyo','University of Uyo','university-of-uyo','active','university','F','Akwa Ibom')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_usmanu-danfodiyo-university-sokoto','Usmanu Danfodiyo University, Sokoto','usmanu-danfodiyo-university-sokoto','active','university','F','Sokoto')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_venite-university-iloro-ekiti','Venite University, Iloro-Ekiti','venite-university-iloro-ekiti','active','university','P','Ekiti')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_veritas-university-abuja','Veritas University, Abuja','veritas-university-abuja','active','university','P','FCT')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_wellspring-university-evbuobanosa','Wellspring University, Evbuobanosa','wellspring-university-evbuobanosa','active','university','P','Edo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_wesley-university-ondo','Wesley University, Ondo','wesley-university-ondo','active','university','P','Ondo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_western-delta-university-oghara','Western Delta University, Oghara','western-delta-university-oghara','active','university','P','Delta')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_westland-university-iwo','Westland University, Iwo','westland-university-iwo','active','university','P','Osun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_wigwe-university-isiokpo','Wigwe University, Isiokpo','wigwe-university-isiokpo','active','university','P','Rivers')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_yobe-state-university-damaturu','Yobe State University, Damaturu','yobe-state-university-damaturu','active','university','S','Yobe')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_yusuf-maitama-sule-federal-university-of-education-kano','Yusuf Maitama Sule Federal University of Education, Kano','yusuf-maitama-sule-federal-university-of-education-kano','active','university','F','Kano')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_yusuf-maitama-sule-university-kano','Yusuf Maitama Sule University, Kano','yusuf-maitama-sule-university-kano','active','university','S','Kano')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_abdu-gusau-polytechnic-talata-mafara','Abdu Gusau Polytechnic, Talata Mafara','abdu-gusau-polytechnic-talata-mafara','active','polytechnic','S','Zamfara')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_abia-state-polytechnic-aba','Abia State Polytechnic, Aba','abia-state-polytechnic-aba','active','polytechnic','S','Abia')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_abubakar-tatari-ali-polytechnic-bauchi','Abubakar Tatari Ali Polytechnic, Bauchi','abubakar-tatari-ali-polytechnic-bauchi','active','polytechnic','S','Bauchi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_adamawa-state-polytechnic-yola','Adamawa State Polytechnic, Yola','adamawa-state-polytechnic-yola','active','polytechnic','S','Adamawa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_akanu-ibiam-federal-polytechnic-unwana','Akanu Ibiam Federal Polytechnic, Unwana','akanu-ibiam-federal-polytechnic-unwana','active','polytechnic','F','Ebonyi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_akwa-ibom-state-polytechnic-ikot-osurua','Akwa Ibom State Polytechnic, Ikot Osurua','akwa-ibom-state-polytechnic-ikot-osurua','active','polytechnic','S','Akwa Ibom')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_allover-central-polytechnic-sango-otta','Allover Central Polytechnic, Sango-Otta','allover-central-polytechnic-sango-otta','active','polytechnic','P','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_anambra-state-polytechnic-mgbakwu','Anambra State Polytechnic, Mgbakwu','anambra-state-polytechnic-mgbakwu','active','polytechnic','S','Anambra')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_benue-state-polytechnic-ugbokolo','Benue State Polytechnic, Ugbokolo','benue-state-polytechnic-ugbokolo','active','polytechnic','S','Benue')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_binyaminu-usman-polytechnic-hadejia','Binyaminu Usman Polytechnic, Hadejia','binyaminu-usman-polytechnic-hadejia','active','polytechnic','S','Jigawa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_bolmor-polytechnic-ibadan','Bolmor Polytechnic, Ibadan','bolmor-polytechnic-ibadan','active','polytechnic','P','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_captain-elechi-amadi-polytechnic-port-harcourt','Captain Elechi Amadi Polytechnic, Port Harcourt','captain-elechi-amadi-polytechnic-port-harcourt','active','polytechnic','S','Rivers')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_citi-polytechnic-abuja','Citi Polytechnic, Abuja','citi-polytechnic-abuja','active','polytechnic','P','FCT')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_covenant-polytechnic-aba','Covenant Polytechnic, Aba','covenant-polytechnic-aba','active','polytechnic','P','Abia')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_crown-polytechnic-ado-ekiti','Crown Polytechnic, Ado-Ekiti','crown-polytechnic-ado-ekiti','active','polytechnic','P','Ekiti')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_delta-state-polytechnic-ogwashi-uku','Delta State Polytechnic, Ogwashi-Uku','delta-state-polytechnic-ogwashi-uku','active','polytechnic','S','Delta')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_delta-state-polytechnic-otefe-oghara','Delta State Polytechnic, Otefe-Oghara','delta-state-polytechnic-otefe-oghara','active','polytechnic','S','Delta')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_delta-state-polytechnic-ozoro','Delta State Polytechnic, Ozoro','delta-state-polytechnic-ozoro','active','polytechnic','S','Delta')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_dorben-polytechnic-abuja','Dorben Polytechnic, Abuja','dorben-polytechnic-abuja','active','polytechnic','P','FCT')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_edo-state-polytechnic-usen','Edo State Polytechnic, Usen','edo-state-polytechnic-usen','active','polytechnic','S','Edo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_enugu-state-polytechnic-iwollo','Enugu State Polytechnic, Iwollo','enugu-state-polytechnic-iwollo','active','polytechnic','S','Enugu')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-of-oil-and-gas-bonny','Federal Polytechnic of Oil and Gas, Bonny','federal-polytechnic-of-oil-and-gas-bonny','active','polytechnic','F','Rivers')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-ado-ekiti','Federal Polytechnic, Ado-Ekiti','federal-polytechnic-ado-ekiti','active','polytechnic','F','Ekiti')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-auchi','Federal Polytechnic, Auchi','federal-polytechnic-auchi','active','polytechnic','F','Edo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-ayede','Federal Polytechnic, Ayede','federal-polytechnic-ayede','active','polytechnic','F','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-bali','Federal Polytechnic, Bali','federal-polytechnic-bali','active','polytechnic','F','Taraba')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-bauchi','Federal Polytechnic, Bauchi','federal-polytechnic-bauchi','active','polytechnic','F','Bauchi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-bida','Federal Polytechnic, Bida','federal-polytechnic-bida','active','polytechnic','F','Niger')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-damaturu','Federal Polytechnic, Damaturu','federal-polytechnic-damaturu','active','polytechnic','F','Yobe')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-daura','Federal Polytechnic, Daura','federal-polytechnic-daura','active','polytechnic','F','Katsina')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-ede','Federal Polytechnic, Ede','federal-polytechnic-ede','active','polytechnic','F','Osun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-ekowe','Federal Polytechnic, Ekowe','federal-polytechnic-ekowe','active','polytechnic','F','Bayelsa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-gwandu','Federal Polytechnic, Gwandu','federal-polytechnic-gwandu','active','polytechnic','F','Kebbi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-idah','Federal Polytechnic, Idah','federal-polytechnic-idah','active','polytechnic','F','Kogi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-ilaro','Federal Polytechnic, Ilaro','federal-polytechnic-ilaro','active','polytechnic','F','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-ile-oluji','Federal Polytechnic, Ile-Oluji','federal-polytechnic-ile-oluji','active','polytechnic','F','Ondo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-kabo','Federal Polytechnic, Kabo','federal-polytechnic-kabo','active','polytechnic','F','Kano')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-kaltungo','Federal Polytechnic, Kaltungo','federal-polytechnic-kaltungo','active','polytechnic','F','Gombe')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-kaura-namoda','Federal Polytechnic, Kaura Namoda','federal-polytechnic-kaura-namoda','active','polytechnic','F','Zamfara')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-monguno','Federal Polytechnic, Monguno','federal-polytechnic-monguno','active','polytechnic','F','Borno')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-mubi','Federal Polytechnic, Mubi','federal-polytechnic-mubi','active','polytechnic','F','Adamawa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-nasarawa','Federal Polytechnic, Nasarawa','federal-polytechnic-nasarawa','active','polytechnic','F','Nasarawa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-nekede-owerri','Federal Polytechnic, Nekede, Owerri','federal-polytechnic-nekede-owerri','active','polytechnic','F','Imo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-nyak-shendam','Federal Polytechnic, Nyak, Shendam','federal-polytechnic-nyak-shendam','active','polytechnic','F','Plateau')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-offa','Federal Polytechnic, Offa','federal-polytechnic-offa','active','polytechnic','F','Kwara')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-oko','Federal Polytechnic, Oko','federal-polytechnic-oko','active','polytechnic','F','Anambra')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-orogun','Federal Polytechnic, Orogun','federal-polytechnic-orogun','active','polytechnic','F','Delta')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-ugep','Federal Polytechnic, Ugep','federal-polytechnic-ugep','active','polytechnic','F','Cross River')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-ugwuolawo','Federal Polytechnic, Ugwuolawo','federal-polytechnic-ugwuolawo','active','polytechnic','F','Enugu')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-ukana','Federal Polytechnic, Ukana','federal-polytechnic-ukana','active','polytechnic','F','Akwa Ibom')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-polytechnic-wannune','Federal Polytechnic, Wannune','federal-polytechnic-wannune','active','polytechnic','F','Benue')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_fidei-polytechnic-gboko','Fidei Polytechnic, Gboko','fidei-polytechnic-gboko','active','polytechnic','P','Benue')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_gateway-ict-polytechnic-saapade','Gateway ICT Polytechnic, Saapade','gateway-ict-polytechnic-saapade','active','polytechnic','S','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_gombe-state-polytechnic-bajoga','Gombe State Polytechnic, Bajoga','gombe-state-polytechnic-bajoga','active','polytechnic','S','Gombe')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_hassan-usman-katsina-polytechnic-katsina','Hassan Usman Katsina Polytechnic, Katsina','hassan-usman-katsina-polytechnic-katsina','active','polytechnic','S','Katsina')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_heritage-polytechnic-ikot-udota','Heritage Polytechnic, Ikot Udota','heritage-polytechnic-ikot-udota','active','polytechnic','P','Akwa Ibom')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_ibadan-city-polytechnic-ibadan','Ibadan City Polytechnic, Ibadan','ibadan-city-polytechnic-ibadan','active','polytechnic','P','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_igbajo-polytechnic-igbajo','Igbajo Polytechnic, Igbajo','igbajo-polytechnic-igbajo','active','polytechnic','P','Osun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_imo-state-polytechnic-umuagwo','Imo State Polytechnic, Umuagwo','imo-state-polytechnic-umuagwo','active','polytechnic','S','Imo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_institute-of-management-and-technology-enugu','Institute of Management and Technology, Enugu','institute-of-management-and-technology-enugu','active','polytechnic','S','Enugu')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_interlink-polytechnic-ijebu-jesa','Interlink Polytechnic, Ijebu-Jesa','interlink-polytechnic-ijebu-jesa','active','polytechnic','P','Osun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_isa-mustapha-agwai-i-polytechnic-lafia','Isa Mustapha Agwai I Polytechnic, Lafia','isa-mustapha-agwai-i-polytechnic-lafia','active','polytechnic','S','Nasarawa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_kaduna-polytechnic-kaduna','Kaduna Polytechnic, Kaduna','kaduna-polytechnic-kaduna','active','polytechnic','F','Kaduna')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_kano-state-polytechnic-kano','Kano State Polytechnic, Kano','kano-state-polytechnic-kano','active','polytechnic','S','Kano')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_kenule-beeson-saro-wiwa-polytechnic-bori','Kenule Beeson Saro-Wiwa Polytechnic, Bori','kenule-beeson-saro-wiwa-polytechnic-bori','active','polytechnic','S','Rivers')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_kings-polytechnic-ubiaja','Kings Polytechnic, Ubiaja','kings-polytechnic-ubiaja','active','polytechnic','P','Edo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_kogi-state-polytechnic-lokoja','Kogi State Polytechnic, Lokoja','kogi-state-polytechnic-lokoja','active','polytechnic','S','Kogi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_kwara-state-polytechnic-ilorin','Kwara State Polytechnic, Ilorin','kwara-state-polytechnic-ilorin','active','polytechnic','S','Kwara')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_lagos-city-polytechnic-ikeja','Lagos City Polytechnic, Ikeja','lagos-city-polytechnic-ikeja','active','polytechnic','P','Lagos')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_lagos-state-polytechnic-ikorodu','Lagos State Polytechnic, Ikorodu','lagos-state-polytechnic-ikorodu','active','polytechnic','S','Lagos')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_lens-polytechnic-offa','Lens Polytechnic, Offa','lens-polytechnic-offa','active','polytechnic','P','Kwara')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_mai-idris-alooma-polytechnic-geidam','Mai Idris Alooma Polytechnic, Geidam','mai-idris-alooma-polytechnic-geidam','active','polytechnic','S','Yobe')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_mohammed-abdullahi-wase-polytechnic-wase','Mohammed Abdullahi Wase Polytechnic, Wase','mohammed-abdullahi-wase-polytechnic-wase','active','polytechnic','S','Plateau')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_moshood-abiola-polytechnic-abeokuta','Moshood Abiola Polytechnic, Abeokuta','moshood-abiola-polytechnic-abeokuta','active','polytechnic','S','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_niger-state-polytechnic-zungeru','Niger State Polytechnic, Zungeru','niger-state-polytechnic-zungeru','active','polytechnic','S','Niger')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_nigerian-institute-of-leather-and-science-technology-zaria','Nigerian Institute of Leather and Science Technology, Zaria','nigerian-institute-of-leather-and-science-technology-zaria','active','polytechnic','F','Kaduna')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_nuhu-bamalli-polytechnic-zaria','Nuhu Bamalli Polytechnic, Zaria','nuhu-bamalli-polytechnic-zaria','active','polytechnic','S','Kaduna')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_oke-ogun-polytechnic-saki','Oke-Ogun Polytechnic, Saki','oke-ogun-polytechnic-saki','active','polytechnic','S','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_osun-state-college-of-technology-esa-oke','Osun State College of Technology, Esa-Oke','osun-state-college-of-technology-esa-oke','active','polytechnic','S','Osun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_osun-state-polytechnic-iree','Osun State Polytechnic, Iree','osun-state-polytechnic-iree','active','polytechnic','S','Osun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_petroleum-training-institute-effurun','Petroleum Training Institute, Effurun','petroleum-training-institute-effurun','active','polytechnic','F','Delta')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_plateau-state-polytechnic-barkin-ladi','Plateau State Polytechnic, Barkin Ladi','plateau-state-polytechnic-barkin-ladi','active','polytechnic','S','Plateau')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_ramat-polytechnic-maiduguri','Ramat Polytechnic, Maiduguri','ramat-polytechnic-maiduguri','active','polytechnic','S','Borno')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_rufus-giwa-polytechnic-owo','Rufus Giwa Polytechnic, Owo','rufus-giwa-polytechnic-owo','active','polytechnic','S','Ondo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_shaka-polytechnic-benin-city','Shaka Polytechnic, Benin City','shaka-polytechnic-benin-city','active','polytechnic','P','Edo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_taraba-state-polytechnic-suntai','Taraba State Polytechnic, Suntai','taraba-state-polytechnic-suntai','active','polytechnic','S','Taraba')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_temple-gate-polytechnic-aba','Temple Gate Polytechnic, Aba','temple-gate-polytechnic-aba','active','polytechnic','P','Abia')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_the-polytechnic-ibadan','The Polytechnic, Ibadan','the-polytechnic-ibadan','active','polytechnic','S','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_umaru-ali-shinkafi-polytechnic-sokoto','Umaru Ali Shinkafi Polytechnic, Sokoto','umaru-ali-shinkafi-polytechnic-sokoto','active','polytechnic','S','Sokoto')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_waziri-umaru-federal-polytechnic-birnin-kebbi','Waziri Umaru Federal Polytechnic, Birnin Kebbi','waziri-umaru-federal-polytechnic-birnin-kebbi','active','polytechnic','F','Kebbi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_yaba-college-of-technology-lagos','Yaba College of Technology, Lagos','yaba-college-of-technology-lagos','active','polytechnic','F','Lagos')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_adamawa-state-college-of-education-hong','Adamawa State College of Education, Hong','adamawa-state-college-of-education-hong','active','college','S','Adamawa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_adamu-augie-college-of-education-argungu','Adamu Augie College of Education, Argungu','adamu-augie-college-of-education-argungu','active','college','S','Kebbi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_adeniran-ogunsanya-college-of-education-ijanikin','Adeniran Ogunsanya College of Education, Ijanikin','adeniran-ogunsanya-college-of-education-ijanikin','active','college','S','Lagos')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_akwa-ibom-state-college-of-education-afaha-nsit','Akwa Ibom State College of Education, Afaha Nsit','akwa-ibom-state-college-of-education-afaha-nsit','active','college','S','Akwa Ibom')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_aminu-saleh-college-of-education-azare','Aminu Saleh College of Education, Azare','aminu-saleh-college-of-education-azare','active','college','S','Bauchi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_bayelsa-state-college-of-education-sagbama','Bayelsa State College of Education, Sagbama','bayelsa-state-college-of-education-sagbama','active','college','S','Bayelsa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_college-of-education-akwanga','College of Education, Akwanga','college-of-education-akwanga','active','college','S','Nasarawa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_college-of-education-gindiri','College of Education, Gindiri','college-of-education-gindiri','active','college','S','Plateau')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_college-of-education-katsina-ala','College of Education, Katsina-Ala','college-of-education-katsina-ala','active','college','S','Benue')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_college-of-education-langtang','College of Education, Langtang','college-of-education-langtang','active','college','S','Plateau')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_college-of-education-oju','College of Education, Oju','college-of-education-oju','active','college','S','Benue')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_college-of-education-waka-biu','College of Education, Waka-Biu','college-of-education-waka-biu','active','college','S','Borno')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_cross-river-state-college-of-education-akamkpa','Cross River State College of Education, Akamkpa','cross-river-state-college-of-education-akamkpa','active','college','S','Cross River')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_delta-state-college-of-education-mosogar','Delta State College of Education, Mosogar','delta-state-college-of-education-mosogar','active','college','S','Delta')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_delta-state-college-of-education-warri','Delta State College of Education, Warri','delta-state-college-of-education-warri','active','college','S','Delta')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_ebonyi-state-college-of-education-ikwo','Ebonyi State College of Education, Ikwo','ebonyi-state-college-of-education-ikwo','active','college','S','Ebonyi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_edo-state-college-of-education-igueben','Edo State College of Education, Igueben','edo-state-college-of-education-igueben','active','college','S','Edo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_enugu-state-college-of-education-technical-enugu','Enugu State College of Education (Technical), Enugu','enugu-state-college-of-education-technical-enugu','active','college','S','Enugu')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_fct-college-of-education-zuba','FCT College of Education, Zuba','fct-college-of-education-zuba','active','college','S','FCT')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-agriculture-akure','Federal College of Agriculture, Akure','federal-college-of-agriculture-akure','active','college','F','Ondo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-agriculture-ibadan','Federal College of Agriculture, Ibadan','federal-college-of-agriculture-ibadan','active','college','F','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-agriculture-ishiagu','Federal College of Agriculture, Ishiagu','federal-college-of-agriculture-ishiagu','active','college','F','Ebonyi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-animal-health-and-production-technology-ibadan','Federal College of Animal Health and Production Technology, Ibadan','federal-college-of-animal-health-and-production-technology-ibadan','active','college','F','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-education-special-oyo','Federal College of Education (Special), Oyo','federal-college-of-education-special-oyo','active','college','F','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-education-technical-akoka','Federal College of Education (Technical), Akoka','federal-college-of-education-technical-akoka','active','college','F','Lagos')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-education-technical-asaba','Federal College of Education (Technical), Asaba','federal-college-of-education-technical-asaba','active','college','F','Delta')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-education-technical-bichi','Federal College of Education (Technical), Bichi','federal-college-of-education-technical-bichi','active','college','F','Kano')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-education-technical-gombe','Federal College of Education (Technical), Gombe','federal-college-of-education-technical-gombe','active','college','F','Gombe')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-education-technical-gusau','Federal College of Education (Technical), Gusau','federal-college-of-education-technical-gusau','active','college','F','Zamfara')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-education-technical-potiskum','Federal College of Education (Technical), Potiskum','federal-college-of-education-technical-potiskum','active','college','F','Yobe')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-education-technical-umunze','Federal College of Education (Technical), Umunze','federal-college-of-education-technical-umunze','active','college','F','Anambra')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-education-abeokuta','Federal College of Education, Abeokuta','federal-college-of-education-abeokuta','active','college','F','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-education-eha-amufu','Federal College of Education, Eha-Amufu','federal-college-of-education-eha-amufu','active','college','F','Enugu')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-education-katsina','Federal College of Education, Katsina','federal-college-of-education-katsina','active','college','F','Katsina')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-education-obudu','Federal College of Education, Obudu','federal-college-of-education-obudu','active','college','F','Cross River')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-education-odugbo','Federal College of Education, Odugbo','federal-college-of-education-odugbo','active','college','F','Benue')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-education-okene','Federal College of Education, Okene','federal-college-of-education-okene','active','college','F','Kogi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-education-omoku','Federal College of Education, Omoku','federal-college-of-education-omoku','active','college','F','Rivers')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-education-osiele-abeokuta','Federal College of Education, Osiele, Abeokuta','federal-college-of-education-osiele-abeokuta','active','college','F','Ogun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-education-yola','Federal College of Education, Yola','federal-college-of-education-yola','active','college','F','Adamawa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-fisheries-and-marine-technology-lagos','Federal College of Fisheries and Marine Technology, Lagos','federal-college-of-fisheries-and-marine-technology-lagos','active','college','F','Lagos')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_federal-college-of-forestry-ibadan','Federal College of Forestry, Ibadan','federal-college-of-forestry-ibadan','active','college','F','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_gombe-state-college-of-education-billiri','Gombe State College of Education, Billiri','gombe-state-college-of-education-billiri','active','college','S','Gombe')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_havard-wilson-college-of-education-aba','Havard Wilson College of Education, Aba','havard-wilson-college-of-education-aba','active','college','P','Abia')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_isa-kaita-college-of-education-dutsin-ma','Isa Kaita College of Education, Dutsin-Ma','isa-kaita-college-of-education-dutsin-ma','active','college','S','Katsina')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_jigawa-state-college-of-education-gumel','Jigawa State College of Education, Gumel','jigawa-state-college-of-education-gumel','active','college','S','Jigawa')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_kaduna-state-college-of-education-gidan-waya','Kaduna State College of Education, Gidan Waya','kaduna-state-college-of-education-gidan-waya','active','college','S','Kaduna')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_kogi-state-college-of-education-technical-kabba','Kogi State College of Education (Technical), Kabba','kogi-state-college-of-education-technical-kabba','active','college','S','Kogi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_kogi-state-college-of-education-ankpa','Kogi State College of Education, Ankpa','kogi-state-college-of-education-ankpa','active','college','S','Kogi')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_kwara-state-college-of-education-ilorin','Kwara State College of Education, Ilorin','kwara-state-college-of-education-ilorin','active','college','S','Kwara')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_kwara-state-college-of-education-oro','Kwara State College of Education, Oro','kwara-state-college-of-education-oro','active','college','S','Kwara')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_michael-otedola-college-of-primary-education-noforija-epe','Michael Otedola College of Primary Education, Noforija-Epe','michael-otedola-college-of-primary-education-noforija-epe','active','college','S','Lagos')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_niger-state-college-of-education-minna','Niger State College of Education, Minna','niger-state-college-of-education-minna','active','college','S','Niger')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_nwafor-orizu-college-of-education-nsugbe','Nwafor Orizu College of Education, Nsugbe','nwafor-orizu-college-of-education-nsugbe','active','college','S','Anambra')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_osun-state-college-of-education-ila-orangun','Osun State College of Education, Ila-Orangun','osun-state-college-of-education-ila-orangun','active','college','S','Osun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_osun-state-college-of-education-ilesa','Osun State College of Education, Ilesa','osun-state-college-of-education-ilesa','active','college','S','Osun')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_oyo-state-college-of-education-lanlate','Oyo State College of Education, Lanlate','oyo-state-college-of-education-lanlate','active','college','S','Oyo')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_peaceland-college-of-education-enugu','Peaceland College of Education, Enugu','peaceland-college-of-education-enugu','active','college','P','Enugu')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_shehu-shagari-college-of-education-sokoto','Shehu Shagari College of Education, Sokoto','shehu-shagari-college-of-education-sokoto','active','college','S','Sokoto')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_taraba-state-college-of-education-zing','Taraba State College of Education, Zing','taraba-state-college-of-education-zing','active','college','S','Taraba')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_umar-suleiman-college-of-education-gashua','Umar Suleiman College of Education, Gashua','umar-suleiman-college-of-education-gashua','active','college','S','Yobe')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
INSERT INTO institutions (id,name,slug,status,institution_type,ownership,state)
VALUES ('inst_zamfara-state-college-of-education-maru','Zamfara State College of Education, Maru','zamfara-state-college-of-education-maru','active','college','S','Zamfara')
ON CONFLICT(slug) DO UPDATE SET institution_type=excluded.institution_type, ownership=excluded.ownership, state=excluded.state;
