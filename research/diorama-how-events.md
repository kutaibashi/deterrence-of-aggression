# Diorama: how each place changed hands, and sourced strikes

Research pass of 2026-12-03 (Task 2). The values are in `pipeline/content/days.json`. The owner reviews this list in the preview (Task 12).

## Counts

- Captures (places without `capture: false`): 118. That is 108 liberated, 6 SDF, 3 SFA and 1 IDF.
- `how` after round 2 (2026-12-03): **fought 47**, **withdrawal 32**, **entered 9**, **unset 30**. Round 1 had fought 15, withdrawal 24, entered 7, unset 72. The diorama draws unset as `entered`, so no fighting is shown without a source.
- `quiet: true`: 2 (d5s5 Tal Rifaat and Menagh). No round-2 capture needed it: every newly set `fought` is between the liberating forces and the regime.
- `retreatTo` (new): 15 captures. `abandoned: true` (new): 2 (Aleppo, Nayrab airbase). See round 2 below.
- Diorama-only control overlay (new): the SDF pocket at Tal Rifaat and Menagh, held from the start until d5s5 (`pipeline/content/control-diorama.json`).
- Events: 15 in total. **airstrike 8** (all `russia`), **shelling 3** (`regime`), **drone 4** (`liberated`).

## Rules used

- `fought`: a source says there was fighting, clashes, storming or a battle at that place. «تحرير», "captured" or "took control" on its own is not enough, so those places are left unset.
- `withdrawal`: a source says the regime (or, for Qusayr, Hezbollah) withdrew or pulled out of that place.
- `entered`: a source says the place was taken without fighting (or the brief fixes the value: Salamiyah, the SFA places).
- A statement about a whole region, such as "retreated from most of Idlib Governorate", is **not** used for the single towns in it. Those towns stay unset and are listed under Candidates below.
- Step sources come only from `sources.json`. Adding to that file would change `syrianzone/resources/data/war-room/sources.json`, because `assemble.mjs` copies it whole. Sources used only by the diorama are therefore kept in `pipeline/content/sources-diorama.json`, which assemble never reads; places and events may cite them. Some quotes come from a source that is in `sources.json` but not in the step's own source list. Those rows are marked *(not in step sources)*.
- ASR spellings in the army series quotes are kept as transcribed, with the right name in brackets.

## How each capture changed hands

| Step | Place | how | Source | Decisive sentence |
|---|---|---|---|---|
| d1s2 | الشيخ عقيل | fought | aj-ar-launch *(not in step sources; cited by d1s1)* | «ووفق المصادر، فإن "اشتباكات عنيفة تدور رحاها بين الطرفين على محاور الشيخ عقيل والفوج 46 منذ ساعات الفجر"» |
| d1s3 | الفوج 46 | fought | series-d1 (also aj-ar-launch) | «السادسة وأربع وعشرون دقيقة مساء أعلن تحرير الفوج السادس والأربعين بعد ساعات من المواجهات الحاسمة» |
| d2s4 | كفر ناها | fought | series-d2 | «بدأت معركة اقتحام بلدة كفرنا [كفر ناها] … واحد وخمسون دقيقة كانت كافية لإعلان نتيجة المعركة» |
| d2s6 | ياقد العدس | fought | series-d2 | «الثانية بعد الظهر انطلقت عمليات اقتحام وتأمين بلدة ياقد العدس وريف المهندسين الأول» |
| d3s4 | حي الحمدانية | fought | wp-aleppo, aj-11maps *(neither in step sources)* | "rebels entered the Hamdaniyah and New Aleppo neighborhoods in the city, after carrying out a double suicide bombing with two car bombs" (wp-aleppo); "rebel forces had entered parts of Aleppo city after detonating two car bombs and engaging government forces on the city's western edge" (aj-11maps) |
| d3s6 | سراقب | fought | wp-offensives, wp-ar-offensive *(not in step sources)* | "Strong fighting around the town of Saraqib continued." / «واستمرت الاشتباكات العنيفة حول بلدة سراقب» |
| d3s7 | حلب | fought | wp-aleppo | "Clashes were reported elsewhere in the city, including its center." (The same article: by the morning of 30 Nov rebels took most of the city "facing little resistance".) |
| d4s1 | مطار النيرب | withdrawal | wp-aleppo *(not in step sources)* | "the remaining loyalist troops -including the 25th Division at al-Nayrab airbase- organized no further substantial resistance, instead joining the general retreat southward." |
| d4s5 | خان شيخون | withdrawal | wp-hama *(not in step sources)* | "booby-trapped missiles in a former SAA warehouse that was abandoned by retreating government forces in the city." |
| d4s7 | مطار حلب الدولي | entered | wp-aleppo *(not in step sources)*, wp-offensives | "In the evening, rebels took control of Aleppo airport from the SDF without clashes." / "after the local SDF troops opted to withdraw" |
| d4s8 | نبل | withdrawal | wp-offensives | "the SDF captured Aleppo International Airport and the towns of Nubbul and Al-Zahraa, following the withdrawal of pro-government forces." |
| d4s8 | الزهراء | withdrawal | wp-offensives | same sentence |
| d4s8 | دير حافر | withdrawal | wp-offensives | "the Syrian Democratic Forces (SDF) entered the towns of Dayr Hafir, Tell Aran, Tell Hasel, and the Shaykh Najjar district of Aleppo city, taking over from pro-government forces." |
| d5s5 | تل رفعت | fought + quiet | aa-minnigh, shafaq-tellrifaat, rudaw-0112 (diorama sources, in the place's `sources`); wp-dawn | "Fierce clashes between SNA forces and PKK/YPG terrorists are ongoing along the northern, northeastern, eastern, and southern fronts of Tel Rifat." (Anadolu, 1 Dec; Anadolu's wording) / "On Sunday, SOHR director Rami Abdulrahman described "intense clashes" in Tel Rifaat, noting battles between Turkiye-aligned factions and SDF forces along the frontlines" (Shafaq News) / "Media affiliated with the Kurdish-led Rojava administration on Sunday reported fierce clashes between the SDF and Turkish-backed militants in northern Aleppo province, near the Kurdish-held town of Tal Rifaat" (Rudaw) |
| d5s5 | مطار منغ | fought + quiet | aa-minnigh, shafaq-tellrifaat, rudaw-0112; wp-dawn | "The Syrian National Army (SNA) has taken control of the strategically significant Minnigh Airbase as part of "Operation Dawn of Freedom."" The clashes quoted above are reported around Tel Rifaat; none of these sources names clashes at the airbase itself. The value was set by the brief. |
| d6s4 | كرناز | fought | wp-hama | "clashes between opposition and pro-government forces intensified in Hama Governorate, particularly near the towns of Karnaz and Suran." |
| d7s1 | صوران | fought | wp-hama | the same sentence (2 Dec); Soran was taken on 3 Dec ("capturing the towns of Taybat al-Imam, Halfaya, Soran, and Maardis. Fighting intensified in the evening") |
| d8s2 | خطاب | fought | wp-hama (also wp-ar-offensive) | "Heavy clashes continued into the night with the rebels capturing the towns of Khitab and Mubarakat" / «ذروة المعارك المحتدمة لاسيما في رحبة الدبابات قرب خطاب» |
| d8s2 | المباركات | fought | wp-hama | same sentence |
| d9s2 | حماة | fought | wp-hama | "Airstrikes by pro-government forces were reported on the eastern side, concurrently with fighting opposition forces. The Turkish-backed Sultan Suleiman Shah Division … joined the fight for control over the city." (The same day the army withdrew: cnn-1205 "army withdraws from Hama".) |
| d9s2 | مطار حماة العسكري | withdrawal | wp-hama | "pro-government forces began withdrawing from both the city of Hama and its airbase." |
| d9s3 | السلمية | entered | wp-hama | "opposition forces entered Salamiyah without fighting, after reaching an agreement with the city's elders and the religious Ismaili council." |
| d10s1 | الرستن | withdrawal | wp-homs | "Government forces reportedly withdrew from al-Rastan" |
| d10s1 | تلبيسة | withdrawal | wp-hama *(not in step sources)* | "pro-government forces withdrew from the cities of Salamiyah and Talbiseh towards the city of Homs" |
| d10s2 | درعا | withdrawal | wp-offensives *(not in step sources)*, aj-daraa-1207 | "captured its capital Daraa, as well as 90% of the province, as pro-government forces withdrew towards the capital Damascus." / "The Syrian army has withdrawn from much of the southern region" |
| d10s3 | السويداء | withdrawal | aj-daraa-1207, wp-offensives *(neither in step sources)* | "In neighbouring Sweida, the Syrian Observatory and local media said the Syrian army had withdrawn … as local fighters took control of several checkpoints." / "following the pro-Assad forces' withdrawal from the city" |
| d10s4 | دير الزور | withdrawal | wp-dez (brief) | "pro-government forces also began withdrawing from the cities of Deir ez-Zor, Mayadin, Al-Quriyah and Abu Kamal … Shortly after the government withdrawal, SDF forces crossed the Euphrates river to enter the city of Deir ez-Zor" |
| d10s4 | الميادين | withdrawal | wp-dez (brief) | same sentence |
| d10s4 | البوكمال | withdrawal | wp-dez (brief) | same sentence; "Further south, the SDF also seized Abu Kamal near the Iraqi border." |
| d11s1 | القنيطرة | withdrawal | wp-south | "rebels also seized Quneitra Governorate after pro-government forces withdrew towards Damascus." |
| d11s2 | داريا, قطنا, الكسوة, الضمير, المعضمية, جرمانا | withdrawal | wp-damascus | "By the evening, pro-government forces had left the towns on the outskirts of Damascus, including Jaramana, Qatana, Muadamiyat al-Sham, Darayya, Al-Kiswah, Al-Dumayr" |
| d11s2 | يبرود | withdrawal | wp-damascus | "pro-government forces withdrew from the towns of Assal al-Ward, Yabroud, Flitah, Al-Naseriyah and Artouz" |
| d11s3 | أحياء حمص الشمالية | fought | wp-homs | "HTS-led rebels had reached the outskirts of Homs city amid heavy fighting." |
| d11s4 | تدمر, السخنة, القريتين | entered | wp-homs *(not in step sources)* (value set by the brief) | "The rebels captured Palmyra, Al-Sukhnah and Al-Qaryatayn." wp-offensives adds that pro-Ba'athist forces "also left the town of Palmyra". |
| d12s1 | حمص | withdrawal | wp-homs; wp-offensives, wp-ar-offensive *(not in step sources)* | "On 7/8 December, it was confirmed that the Ba'athist Syrian forces withdrew from Homs" / «انسحبت قوات النظام بدون أن اشتباكات جديرة بالذكر في حمص أو دمشق» |
| d12s1 | القصير | withdrawal | wp-homs | "Rebels … captured Al-Qusayr, after hundreds of Hebzollah fighters crossed back into Lebanon." |
| d12s2 | دمشق | withdrawal | wp-ar-offensive *(not in step sources)*, wp-damascus | «انسحبت قوات النظام السوري من العاصمة دمشق» / "The Republican Guard … did not organize any defenses of Damascus and offered no resistance" |
| d12s3 | اللاذقية, طرطوس | entered | wp-offensives *(not in step sources)* | "On 8 December, the HTS began advancing on both cities, capturing them without a battle." |

### Round 1 left 72 unset; round 2 set 42 of them

The full round-2 table, quotes and candidates are in `research/diorama-how-events-round2.md`. The round-1 list below is kept for the record; the 30 still unset after round 2 are:

d1s3 أورم الكبرى، عويجل · d2s1 أرناز، كفر بسين · d2s2 كفر بطيخ · d2s3 بسرطون · d2s7 كفر حلب · d3s2 جب كاس، الطلحية، البوابية · d3s3 الحاضر، السابقية، حوير العيس · d3s5 الترنبة · d4s2 جرجناز، تلمنس، حريتان · d4s6 كفرزيتا، مورك، اللطامنة · d5s2 جبل عزان · d5s3 جبل شحشبو، معان، الكبارية، كوكب · d5s4 طيبة الاسم · d6s3 الحماميات · d6s4 بريديج · d7s1 كفراع · d9s1 اللواء 66

Round-1 list:

d1s2 قبتان الجبل، القاسمية، عنجارة · d1s3 أورم الكبرى، عويجل، الهوتة · d2s1 أرناز، كفر بسين · d2s2 داديخ، كفر بطيخ · d2s3 بسرطون، الشيخ علي · d2s5 الزربة · d2s6 خان العسل · d2s7 كفر حلب · d3s1 ميزناز، كفر داعل، بابيص، بشقاتين، بشنطرة، الأربيخ · d3s2 خان طومان، جب كاس، الطلحية، البوابية، زيتان · d3s3 الحاضر، السابقية، حوير العيس · d3s5 خان السبل، الترنبة · d4s2 أبو الظهور، جرجناز، تلمنس، عندان، حريتان · d4s3 معرة النعمان · d4s4 كفرنبل · d4s6 كفرزيتا، مورك، اللطامنة · d4s7 تادف، مطار كويرس · d5s1 خناصر · d5s2 السفيرة، معامل الدفاع، جبل عزان · d5s3 جبل شحشبو، معان، الكبارية، كوكب · d5s4 طيبة الاسم · d6s3 الكركات، الحماميات، قصر أبو سمرة · d6s4 الجبين، تل ملح، بريديج · d7s1 طيبة الإمام، حلفايا، معردس، كفراع · d8s2 الشيخ هلال · d9s1 اللواء 66 · d10s2 معبر نصيب، إزرع، إنخل · d11s1 الصنمين · d12s2 سجن صيدنايا، السيدة زينب · d12s3 جبلة · d12s4 جبل الشيخ (IDF: the diorama draws no Israeli miniatures, see spec 5.3.1)

### Candidates for the owner (sources point one way, but not clearly enough at the place)

| Step | Place | Possible value | Why it was left unset |
|---|---|---|---|
| d1s2 | القاسمية، عنجارة (and قبتان الجبل) | fought | series-d1: «ومع امتداد الاشتباكات توالت إعلانات التّقدّم على محاور أخرى غرب حلب الشّيخ عقيل والقاسمية وعنجارة». The clashes are tied to the axes, not clearly to each town. For Qabtan al-Jabal the series says only «الدخول إلى المواقع». |
| d4s2 | أبو الظهور، جرجناز، تلمنس | withdrawal | wp-offensives: "Pro-government forces retreated from most of the Idlib Governorate, with the exception of Khan Shaykhun and Kafranbel." This is region-level. |
| d4s2 | عندان، حريتان | withdrawal | wp-offensives: "In Aleppo region, pro-government forces withdrew to Aleppo airport, Maskanah, As Safirah and Khanaser road." This is region-level. |
| d4s3 | معرة النعمان | fought or withdrawal | series-d4 «بدأت القوات دخول مدينة معرة النعمان ومع استمرار العمليات داخل المدينة» does not say there was fighting. EN Wikipedia counts Maarat among the Idlib towns the regime retreated from, but AR Wikipedia lists it as an exception. |
| d4s7 | تادف | fought or withdrawal | The sources contradict each other. wp-dawn: "Following intense clashes between SNA forces and those loyal to the Assad government in northern Aleppo Governorate, SNA forces captured the town of Tadef". wp-offensives: "captured the town of Tadef … as pro-government forces began withdrawing from the region." |
| d6s3/d6s4 | الكركات، الجبين، تل ملح، بريديج | fought | wp-hama: "In the evening, the heaviest clashes since the start of the offensive took place … in northern Hama region … Opposition forces took control of the villages of al-Jubain, Tell Malah, Jalamah, al-Jubain, Breidej, Karnaz and al-Karkat". The clashes are region-level. Only Karnaz is named for clashes. |
| d7s1 | طيبة الإمام، حلفايا، معردس | fought | wp-hama: "At least 17 SAA soldiers and 8 HTS fighters were killed in heavy clashes north of Hama." This is region-level. |
| d7s1 | كفراع | fought | wp-ar-offensive names «جبل كفراع» (the hill, not the town) among the peaks of the fighting. |
| d10s2 | معبر نصيب، إزرع، إنخل | withdrawal | Region-level: "90% of the province, as pro-government forces withdrew". For Inkhil, wp-south says opposition forces "besieged the State Security Center" on 29 Nov. |

## Round 2 method (2026-12-03)

- **Where the sources were.** Syria TV (تلفزيون سوريا) ran a live page for each day of the battle, made of short dated items quoting the Military Operations Command. These items often say «بعد معارك» or «بعد اشتباكات» for a single named town, which the army series and Wikipedia do not. Syria TV's anniversary recaps (one per day, Nov–Dec 2025) supplied most of the withdrawal directions. Al Jazeera Net, Asharq Al-Awsat and Shafaq News filled the gaps. Enab Baladi, SOHR and ISW/CTP still refuse scripted reads (403), so they are not cited.
- **Rule refinement.** `fought` now also covers clashes tied to the capture of a **short list (six names or fewer)** that names the place, e.g. «السيطرة على قريتي بشقاتين وباشنطرة … بعد معارك عنيفة». Long lists (Anadolu's 32 villages, Syria TV's 20 villages of eastern Idlib) and whole regions are still not enough; those places stay unset and appear as candidates. A clash on a hill (جبل كفراع) is not used for the village of the same name.
- **`withdrawal`** also covers non-army regime-side forces that left before the attackers arrived (السيدة زينب: the Iranian militias emptied their bases; Qusayr: Hezbollah, as in round 1), and guards who fled (صيدنايا).
- **`entered`** covers a surrender (معبر نصيب) and the IDF's entry onto Jabal al-Sheikh after the Syrian troops had left (Al Jazeera relaying Israeli Army Radio; the diorama draws no Israeli miniatures).
- **New fields.** `retreatTo: [lon, lat]` records where a source says the regime pulled back to; the destination is a city or base centre. `abandoned: true` records equipment a source says the regime **left behind** (or abandoned in a disorderly flight); equipment "seized" (اغتنام) in or after a fight is not enough and is listed as a candidate. Both need the place's own `sources`.
- **SDF pocket.** Outline from the villages the Wikipedia detailed map (Module:Syrian Civil War detailed map rev 1177925227, 30 Sep 2023, the module's last revision before 27 Nov 2024) marks SDF around Tal Rifaat, merged Voronoi cells (`pipeline/build-overlay-shahba.mjs`). Applied by `export-diorama.mjs` to the diorama's snapshots only; the first board is unchanged.
- The diorama-only sources now use Arabic publisher names (round-1 entries changed to الأناضول، شفق نيوز، روداو).

## Events (air strikes, shelling, drone strikes)

| Step | Kind | By | Target (nameAr, lat/lon) | Source | Decisive sentence |
|---|---|---|---|---|---|
| d1s3 | airstrike | russia | الأتارب 36.133, 36.817 | wp-offensives | "Russian fighters also conducted airstrikes around Atarib, Darat Izza, and surrounding villages, while government forces shelled rebel-controlled Idlib, Ariha, Sarmada and other areas in southern Idlib Governorate." (27 Nov) |
| d1s3 | airstrike | russia | دارة عزة 36.282, 36.851 | wp-offensives | same sentence |
| d1s3 | shelling | regime | مدينة إدلب 35.931, 36.634 | wp-offensives, aj-ar-launch | same sentence / «واستهدفت قوات النظام بالصواريخ اليوم المنطقة الصناعية وطريقا رئيسيا بأطراف مدينة إدلب» |
| d1s3 | shelling | regime | أريحا 35.814, 36.609 | wp-offensives | same sentence |
| d1s3 | shelling | regime | سرمدا 36.186, 36.723 | wp-offensives | same sentence |
| d1s4 | drone | liberated | مطار النيرب 36.185, 37.235 | series-d1 | «العاشرة وثلاث وثلاثون دقيقة مساء أعلنت إدارة العمليات العسكرية استهداف مطار النيرة بالعسكري [النيرب العسكري] بطائرات مسيرة» |
| d2s5 | airstrike | russia | الأتارب 36.133, 36.817 | wp-offensives, wp-nw | "A Russian airstrike killed fifteen civilians in Atarib in the western Aleppo countryside." (28 Nov) |
| d4s1 | airstrike | russia | دوار الباسل في حلب 36.202, 37.134 (city point) | wp-ar-offensive, wp-aleppo | «في 30 نوفمبر/ تشرين الثاني، أفاد المرصد الأورومتوسطي لحقوق الإنسان بمقتل ما لا يقل عن 16 مواطن … في قصف طائرات حربية رجح أنها روسية لحشد بشري عند دوار الباسل في مدينة حلب» / "An airstrike, reportedly carried out by Russian aircraft, killed 16 civilians" |
| d4s2 | airstrike | russia | مدينة إدلب 35.931, 36.634 | wp-offensives, wp-ar-offensive | "Russia launched airstrikes on towns recently captured by rebels … This includes one targeting a refugee camp in Idlib city that killed nine civilians" (30 Nov) |
| d5s2 | airstrike | russia | مستشفى جامعة حلب 36.202, 37.134 (city point) | wp-aleppo, wp-offensives | "Also on 1 December, the Russian Air Force conducted an airstrike on the Aleppo University Hospital, killing 12 people, eight of whom were civilians" |
| d5s3 | airstrike | russia | مدينة إدلب 35.931, 36.634 | aj-11maps | "By Sunday, Syrian and Russian jets intensified their air attacks in Idlib city and positions in Aleppo" (1 Dec) |
| d6s1 | drone | liberated | جبل زين العابدين 35.203, 36.767 | series-d6, wp-hama | «استهدفت إحداها تجمعا لضباط قوات النظام في جبل زين العابدين» / "a rebel drone strike targeting a gathering of pro-government military leaders near Jabal Zayn al-Abidin" |
| d6s1 | drone | liberated | مطار حماة العسكري 35.119, 36.711 | series-d6 | «كما شملت الضربات اجتماعا لقيادات من الحرس الجمهوري في منطقة مصياف ومواقع عسكرية في مطار حماة العسكري» |
| d6s1 | drone | liberated | مصياف 35.066, 36.34 | series-d6 | the same sentence; «ثلاثة مواقع توزعت عليها الضربات» |
| d6s2 | airstrike | russia | مدينة إدلب 35.931, 36.634 | wp-offensives, wp-nw | "On 2 December, Russia again launched airstrikes on opposition-held territory, including one on Idlib city that killed 11 civilians." |

### Not added

- **Shelling of Saraqib**: not found in any readable source for 27 Nov – 8 Dec 2024. I checked Wikipedia (EN and AR), Al Jazeera, Airwars incidents RS4905–RS4985, Anadolu, Shafaq, and web searches in English and Arabic. ISW/CTP, ReliefWeb, Enab Baladi and SOHR return 403. The sources do report fighting around Saraqib (used for `how`) and, in one search snippet only (SOHR), opposition shelling during the assault.
- **Shelling of Sarmin** (27 Nov; an artillery shell hit an olive press and killed a woman, Airwars RS4922, https://airwars.org/incidents/rs4922-november-27-2024): not added. Airwars lists the attacker as contested ("attributed to the Syrian regime forces, Russian military and/or Iranian militia"), so `by: "regime"` would state as fact what the source leaves open.
- **Opposition shelling** of al-Hamdaniya, Aleppo (29 Nov) and of Hama city (2 and 3 Dec), which killed civilians (wp-offensives, wp-hama): sourced, but outside the brief's list. The owner decides.
- **Other sourced strikes not added**: Russian strikes on Morek, Khan Shaykhun, Kafranbel, Hazarin and Tal Kawkaba (30 Nov, wp-ar-offensive); the Russian strike on an SNA headquarters in Mare' (29 Nov); the 1 Dec rebel drone strike that killed the Military Security commander in Hama (wp-hama, place not given); the "more than 45 airstrikes" over northern Hama on 2 Dec (region only); the Russian strike on the Rastan bridge (5 Dec, wp-homs, wp-offensives; exact point not sourced); air strikes on Homs eastern suburbs (6 Dec); and army shelling of Talbiseh and of Daraa (6–7 Dec).
- **Day 1 strikes on command posts** (series-d1: «مقر قيادة عمليات الفوج السابع والأربعين في حور ومقر قيادة عمليات الفوج مئة واثنين في الهوتا»): the narration does not say clearly that these were drone strikes.
