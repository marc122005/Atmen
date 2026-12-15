# Atmen | أطمن — Database Design (ERD & Mapping)

Dec 8, 2026 · @Marc Amgad

## المقدمة والـ conventions

الداتابيز فيها 63 جدول متقسمين على 9 domains. التصميم مبني على الـ Project Plan وشاشات التصميم المعتمد، وماشي على قواعد `DATA` و `TIME` و `AUTHZ` و `PRIV` و `AUDIT` في الـ Engineering Rules. الوثيقة دي هي المرجع اللي `schema.prisma` والـ migrations هيتكتبوا منه.

| الموضوع | القرار | القاعدة |
| --- | --- | --- |
| Primary keys | `id uuid` (v7) في كل الجداول، ماعدا جداول الربط وجداول الـ 1:1 اللي الـ PK بتاعها هو الـ FK | DATA-02 |
| التسمية | Prisma models بـ PascalCase مفرد، والجداول والأعمدة بـ snake\_case والجداول جمع (`Appointment` ← `appointments`) | DATA-01 |
| الوقت | كل `DateTime` نوعه `timestamptz(3)`. كل جدول فيه `created_at` و `updated_at`، والجداول المهمة فيها `created_by_id` | DATA-03، DATA-07 |
| Soft delete | عمود `deleted_at` في السجلات الطبية والروشتات والفواتير والمواعيد والـ consents بس | DATA-05 |
| الفلوس | integer بالقرش، واسم العمود بيخلص بـ `_piasters` | DATA-04 |
| الحالات والأنواع | Postgres enum، والقيم كلها في قسم الـ Enums | DATA-08 |
| التشفير | العمود المشفّر اسمه بيخلص بـ `_enc` وقيمته `v1:iv:tag:ciphertext`. الـ blind index (HMAC) اسمه بيخلص بـ `_hash` | PRIV-02، PRIV-03 |
| عزل العيادات | أي جدول تابع لعيادة فيه `clinic_id` مباشرةً، حتى لو كان ممكن نوصله بـ join | AUTHZ-06 |
| السجل الطبي | الصف مابيتعدلش. التصحيح بيبقى صف جديد فيه `supersedes_id` | DATA-06 |
| المواعيد | `starts_at` و `ends_at` بـ UTC، ومواعيد العمل المتكررة بالتوقيت المحلي ومعاها `timezone` | TIME-06، TIME-07 |

**إزاي تقرا الـ mapping:** `PK` يعني primary key، و `FK → x` يعني foreign key على جدول x، و `UQ` يعني unique، و `IDX` يعني index. العمود اللي جنبه `?` يقبل null. الأعمدة `id` و `created_at` و `updated_at` موجودة في كل جدول، ومش متكررة في الجداول إلا لو فيه حاجة مختلفة.

## نظرة عامة على الـ ERD

&#91;embedded content: الـ 9 domains · الأسهم = foreign keys\]

كل الأسهم طالعة لفوق: الـ AI والفلوس والإشعارات بيشاوروا على جداول Phase 3، ومفيش جدول في Phase 3 بيشاور عليهم. عشان كده نقدر نبنيهم بعدين من غير ما نغيّر الجداول الأساسية. الرسمة ماشية بـ FKs بس، فمش بتبيّن إن الـ consent بيتحكم في الوصول للسجل الطبي: ده بيحصل عن طريق `scope` مش FK.

## الـ ERD والـ Mapping لكل domain

كل domain ليه ERD بالعلاقات (crow's foot) وجدول mapping بالأعمدة والمفاتيح. العمود الأخير في عنوان كل domain بيقول في أنهي Phase الـ migration بتاعته بتتعمل.

### 1. الهوية والدخول (Phase 3)

الجداول دي هي schema بتاعة Better Auth (بتتولّد من الـ CLI بتاعه)، وإحنا بنزوّد عليها الحقول اللي بتاعتنا بس. الـ password hash بيتحفظ في `accounts` جوه Better Auth، ومحدش يلمسه بإيده (`AUTH-01`).

```mermaid
erDiagram
  users ||--o{ sessions : "logs in"
  users ||--o{ accounts : "has"
  users ||--o| two_factors : "secures"
  users ||--o{ passkeys : "registers"
  clinics |o--o{ sessions : "active clinic"
```

| الجدول | الأعمدة | المفاتيح والـ constraints |
| --- | --- | --- |
| `users` | name, email, email\_verified, image?, phone\_enc?, phone\_hash?, role (`user_role`), status (`account_status`), locale, two\_factor\_enabled, last\_login\_at? | PK id · UQ email · CHECK email = lower(email) · UQ phone\_hash |
| `sessions` | user\_id, token, expires\_at, ip\_address?, user\_agent?, active\_clinic\_id? | FK user\_id → users (cascade) · FK active\_clinic\_id → clinics · UQ token · IDX user\_id |
| `accounts` | user\_id, account\_id, provider\_id, password?, access\_token?, refresh\_token?, id\_token?, access\_token\_expires\_at?, refresh\_token\_expires\_at?, scope? | FK user\_id → users (cascade) · UQ (provider\_id, account\_id) · IDX user\_id |
| `verifications` | identifier, value, expires\_at | IDX identifier · مالوش FK (OTP و reset tokens) |
| `two_factors` | user\_id, secret, backup\_codes, verified, failed\_verification\_count, locked\_until? | FK user\_id → users (cascade) · UQ user\_id |
| `passkeys` | user\_id, name?, public\_key, credential\_id, counter, device\_type, backed\_up, transports?, aaguid? | FK user\_id → users (cascade) · UQ credential\_id · IDX user\_id |

- `users.role` هو الـ portal اللي الـ user بيدخله. الدور جوه عيادة معيّنة بيتحفظ في `clinic_members.member_role`، لأن الدكتور ممكن يبقى عضو في أكتر من عيادة (`AUTHZ-05`).
- `users.status` هو حالة الحساب (`PENDING` لحد ما الأدمن يوافق على الرخصة، `SUSPENDED` لو اتوقف). حالة الرخصة نفسها في `doctors` و `clinics`.
- `sessions.active_clinic_id` هي العيادة اللي الـ user مختارها دلوقتي، ومنها `clinicProcedure` بياخد الـ `clinicId` (`API-03`).

### 2. المرضى والدكاترة والدليل (Phase 3)

المريض جدول لوحده مش جزء من `users`، عشان الطفل أو فرد العيلة يبقى ليه ملف طبي وكارت طوارئ من غير ما يكون ليه حساب.

```mermaid
erDiagram
  users ||--o| patients : "is"
  users ||--o| doctors : "is"
  doctors ||--o{ doctor_specialties : "practices"
  specialties ||--o{ doctor_specialties : "includes"
  doctors |o--o{ verification_requests : "submits"
  clinics |o--o{ verification_requests : "submits"
  files ||--o{ verification_requests : "license file"
  users |o--o{ verification_requests : "reviews"
```

| الجدول | الأعمدة | المفاتيح والـ constraints |
| --- | --- | --- |
| `patients` | user\_id?, mrn, full\_name, national\_id\_enc?, national\_id\_hash?, phone\_enc?, phone\_hash?, date\_of\_birth, sex (`sex`), blood\_type? (`blood_type`), governorate? (`governorate`), created\_by\_id | PK id · FK user\_id → users · FK created\_by\_id → users · UQ user\_id · UQ mrn · UQ national\_id\_hash · IDX phone\_hash (مش unique: رقم الأب ممكن يبقى في ملفات ولاده) |
| `doctors` | user\_id, license\_number, title?, bio\_ar?, bio\_en?, years\_experience?, fee\_in\_clinic\_piasters?, fee\_telehealth\_piasters?, verification\_status (`verification_status`), verified\_at?, verified\_by\_id?, rating\_avg, rating\_count | PK id · FK user\_id → users · UQ user\_id · UQ license\_number · FK verified\_by\_id → users |
| `specialties` | slug, name\_ar, name\_en | PK id · UQ slug |
| `doctor_specialties` | doctor\_id, specialty\_id, is\_primary | PK (doctor\_id, specialty\_id) · FK → doctors · FK → specialties |
| `areas` | governorate (`governorate`), slug, name\_ar, name\_en | PK id · UQ (governorate, slug) |
| `verification_requests` | subject\_type (`verification_subject`), doctor\_id?, clinic\_id?, license\_file\_id, status (`verification_status`), submitted\_at, reviewed\_by\_id?, reviewed\_at?, review\_notes? | PK id · FK doctor\_id → doctors · FK clinic\_id → clinics · FK license\_file\_id → files · FK reviewed\_by\_id → users · CHECK واحد بس من doctor\_id و clinic\_id · IDX (status, submitted\_at) |

- الـ MRN بيتولّد على السيرفر ومش حساس، فبيتحفظ عادي وينفع الـ login بيه. الرقم القومي متشفّر ومعاه blind index (`PRIV-03`).
- `areas` هي اللي الـ Booking Agent بيدوّر بيها ("دكتور أسنان في مصر الجديدة")، بدل ما كل فرع يكتب اسم المنطقة بطريقته.
- `rating_avg` و `rating_count` بيتحدّثوا مع كل review جديد، عشان ترتيب الدكاترة مايحتاجش يحسب كل مرة.

### 3. العيادات (Phase 3، والـ tasks والاشتراكات في Phase 5)

العيادة ليها فروع، والفرع فيه أوض. الدكاترة والموظفين بيدخلوا العيادة كأعضاء. المرضى اللي العيادة بتسجّلهم بإيدها ليهم جدول لوحدهم، ولو المريض عنده حساب على Atmen بيترِبط بيه (`AUTHZ-07`).

```mermaid
erDiagram
  users ||--o{ clinics : "owns"
  clinics ||--|{ clinic_branches : "has"
  areas ||--o{ clinic_branches : "located in"
  clinic_branches ||--o{ rooms : "has"
  clinics ||--o{ clinic_members : "employs"
  users ||--o{ clinic_members : "joins"
  clinics ||--o{ clinic_invitations : "invites"
  clinics ||--o{ clinic_patients : "registers"
  patients |o--o{ clinic_patients : "linked to"
  subscription_plans ||--o{ clinic_subscriptions : "priced by"
  clinics ||--o{ clinic_subscriptions : "subscribes"
  clinics ||--o{ clinic_tasks : "tracks"
  clinic_members |o--o{ clinic_tasks : "assigned"
```

| الجدول | الأعمدة | المفاتيح والـ constraints |
| --- | --- | --- |
| `clinics` | owner\_user\_id, name\_ar, name\_en, license\_number, verification\_status (`verification_status`), phone?, email?, logo\_file\_id?, ai\_settings (jsonb), auto\_confirm\_bookings (default false), verified\_at?, verified\_by\_id? | PK id · FK owner\_user\_id → users · FK logo\_file\_id → files · UQ license\_number |
| `clinic_branches` | clinic\_id, name, area\_id, address\_line, latitude?, longitude?, phone?, working\_hours (jsonb), timezone, is\_main | PK id · FK clinic\_id → clinics · FK area\_id → areas · IDX clinic\_id · IDX area\_id · UQ (clinic\_id, id) للـ composite FKs · partial UQ (clinic\_id) WHERE is\_main |
| `rooms` | clinic\_id, branch\_id, name, is\_active | PK id · FK → clinics · FK (clinic\_id, branch\_id) → clinic\_branches · UQ (branch\_id, name) · UQ (branch\_id, id) للـ composite FKs |
| `clinic_members` | clinic\_id, user\_id, member\_role (`clinic_member_role`), status (`member_status`), default\_branch\_id?, job\_title?, salary\_piasters?, joined\_at? | PK id · FK → clinics · FK → users · FK (clinic\_id, default\_branch\_id) → clinic\_branches · CHECK salary\_piasters >= 0 · UQ (clinic\_id, user\_id) · UQ (clinic\_id, id) للـ composite FKs · IDX user\_id |
| `clinic_invitations` | clinic\_id, email, member\_role (`clinic_member_role`), token\_hash, status (`invitation_status`), expires\_at, accepted\_at?, rejected\_at?, invited\_by\_id | PK id · FK → clinics · FK invited\_by\_id → users · UQ token\_hash · IDX (clinic\_id, email) |
| `clinic_patients` | clinic\_id, patient\_id?, file\_number?, full\_name, phone\_enc?, phone\_hash?, date\_of\_birth?, sex?, allergies\_note?, chronic\_conditions\_note?, link\_status (`link_status`), created\_by\_id | PK id · FK → clinics · FK patient\_id → patients · UQ (clinic\_id, file\_number) · UQ (clinic\_id, id) للـ composite FKs · partial UQ (clinic\_id, patient\_id) WHERE patient\_id IS NOT NULL · CHECK patient\_id موجود لو link\_status مش PENDING · IDX (clinic\_id, phone\_hash) |
| `subscription_plans` | code, name\_ar, name\_en, price\_monthly\_piasters, limits (jsonb), is\_active | PK id · UQ code · CHECK price\_monthly\_piasters >= 0 |
| `clinic_subscriptions` | clinic\_id, plan\_id, status (`subscription_status`), starts\_at, ends\_at?, cancelled\_at? | PK id · FK → clinics · FK → subscription\_plans · partial UQ (clinic\_id) WHERE status = 'ACTIVE' |
| `clinic_tasks` | clinic\_id, branch\_id?, title, description?, status (`task_status`), priority (`task_priority`), assignee\_member\_id?, due\_at?, completed\_at?, created\_by\_id | PK id · FK → clinics · FK (clinic\_id, branch\_id) → clinic\_branches · FK (clinic\_id, assignee\_member\_id) → clinic\_members · IDX (clinic\_id, status) |

- `clinic_patients` هو اللي العيادة تشوفه من غير consent: بيانات التسجيل اللي هي كتبتها بس. السجل الطبي الكامل للمريض المربوط محتاج consent زي أي حد.
- `working_hours` بتاعة الفرع للعرض بس (مواعيد فتح الفرع). مواعيد الدكتور الفعلية في `availability_rules`.
- **عزل العيادات في الداتابيز:** الـ FK على الفرع والأوضة ومريض العيادة بيشمل `clinic_id` (أو `branch_id` للأوضة)، فمستحيل ميعاد عيادة (أ) يشاور على مريض أو فرع بتاع عيادة (ب).
- `link_status` بيفضل `PENDING` للمريض اللي مالوش ملف على Atmen.
- `salary_piasters` في `clinic_members` هو المرتب المتفق عليه، والصرف الفعلي بيتسجل في `expenses`.

### 4. المواعيد (Phase 3)

الميعاد دايماً تبع دكتور، وممكن يكون تبع عيادة وفرع وأوضة. المريض بيبقى يا إما مريض على Atmen (`patient_id`) أو مريض مسجّل في العيادة بس (`clinic_patient_id`)، ولازم واحد منهم على الأقل.

```mermaid
erDiagram
  doctors ||--o{ availability_rules : "works"
  clinic_branches |o--o{ availability_rules : "at"
  doctors ||--o{ availability_exceptions : "takes off"
  doctors ||--o{ appointments : "sees"
  patients |o--o{ appointments : "books"
  clinic_patients |o--o{ appointments : "books"
  clinics |o--o{ appointments : "hosts"
  clinic_branches |o--o{ appointments : "at"
  rooms |o--o{ appointments : "in"
  clinic_services |o--o{ appointments : "for"
  appointments ||--o| video_sessions : "runs"
  appointments ||--o| doctor_reviews : "rated by"
  appointments ||--o| calendar_events : "shown as"
  patients ||--o{ doctor_reviews : "writes"
  doctors ||--o{ doctor_reviews : "receives"
```

| الجدول | الأعمدة | المفاتيح والـ constraints |
| --- | --- | --- |
| `availability_rules` | doctor\_id, clinic\_id?, branch\_id?, visit\_type (`visit_type`), weekday (0–6), start\_time (time), end\_time (time), slot\_minutes, buffer\_minutes, timezone, valid\_from (date), valid\_to? (date), is\_active | PK id · FK → doctors · FK → clinics · FK (clinic\_id, branch\_id) → clinic\_branches · CHECK start\_time < end\_time أو end\_time = 00:00 · CHECK branch\_id موجود لو visit\_type = IN\_CLINIC · CHECK clinic\_id موجود لو branch\_id موجود · CHECK weekday من 0 لـ 6 · CHECK slot\_minutes > 0 و buffer\_minutes >= 0 · CHECK valid\_to >= valid\_from · IDX (doctor\_id, weekday) |
| `availability_exceptions` | doctor\_id, starts\_at, ends\_at, type (`exception_type`), reason? | PK id · FK → doctors · CHECK ends\_at > starts\_at · IDX (doctor\_id, starts\_at) |
| `appointments` | doctor\_id, patient\_id?, clinic\_patient\_id?, clinic\_id?, branch\_id?, room\_id?, service\_id?, visit\_type, status (`appointment_status`), source (`booking_source`), starts\_at, ends\_at, reason?, urgency? (`urgency_level`), urgency\_note?, fee\_piasters?, booked\_by\_id, idempotency\_key?, proposed\_starts\_at?, cancelled\_by\_id?, cancelled\_at?, cancel\_reason?, checked\_in\_at?, queue\_number?, reminder\_sent\_at?, deleted\_at? | PK id · FK → doctors, patients, clinics · FK (clinic\_id, service\_id) → clinic\_services · UQ (clinic\_id, id) للـ composite FKs · FK (clinic\_id, clinic\_patient\_id) → clinic\_patients · FK (clinic\_id, branch\_id) → clinic\_branches · FK (branch\_id, room\_id) → rooms · FK booked\_by\_id, cancelled\_by\_id → users · UQ idempotency\_key · CHECK patient\_id أو clinic\_patient\_id موجود · CHECK ends\_at > starts\_at · CHECK fee\_piasters >= 0 · CHECK clinic\_id موجود مع branch\_id أو clinic\_patient\_id أو service\_id، و branch\_id موجود مع room\_id · EXCLUDE ضد التداخل (القسم الجاي) · IDX (doctor\_id, starts\_at) · IDX (patient\_id, starts\_at) · IDX (clinic\_id, starts\_at) · IDX (clinic\_id, status) |
| `video_sessions` | appointment\_id, provider, provider\_room\_id, started\_at?, ended\_at? | PK id · FK → appointments · UQ appointment\_id |
| `calendar_events` | appointment\_id, status (`calendar_event_status`), starts\_at, ends\_at | PK id · FK → appointments (cascade) · UQ appointment\_id |
| `doctor_reviews` | doctor\_id, patient\_id, appointment\_id, rating (1–5), comment?, is\_hidden | PK id · FK → doctors, patients, appointments · UQ appointment\_id · CHECK rating BETWEEN 1 AND 5 |

- `ends_at` بيتحفظ شامل الـ buffer (`TIME-02`)، فالـ exclusion constraint بيحمي الـ buffer كمان.
- `availability_rules` بالتوقيت المحلي (`weekday` + `start_time` + `timezone`)، ومابتتحفظش UTC عشان التوقيت الصيفي (`TIME-07`). المواعيد المتاحة بتتحسب منها ومن `availability_exceptions` ومن المواعيد المحجوزة.
- `end_time = 00:00` معناها نص الليل في آخر اليوم، لأن Prisma مابيعرفش يكتب `24:00`. الشغل اللي بيعدّي نص الليل (8 مساءً لـ 1 صباحاً) بيتكتب قاعدتين.
- `queue_number` و `checked_in_at` هما اللي بيبنوا الـ waiting room في الـ Clinic Overview، من غير جدول منفصل.
- `calendar_events` هو تقويم المريض: صف واحد لكل زيارة من أول ما تتأكد، وبيتحدّث مع الزيارة في نفس الـ transaction (`calendar-events.ts`). لو الميعاد اتغيّر ومحتاج تأكيد تاني بيبقى `TENTATIVE`، ولو اتلغى بيبقى `CANCELLED`.
- `proposed_starts_at` هو الميعاد البديل اللي الدكتور بيقترحه على طلب الحجز.

### 5. السجل الطبي والملفات (Phase 3)

كل حاجة في الـ timeline (تشخيص، تحليل، أشعة، روشتة، حساسية، دوا، ملاحظة) بتبدأ بصف في `medical_records`، وتفاصيلها في جدول فرعي بنفس الـ id (supertype / subtype). كده الـ timeline والـ consent scope والـ audit والـ amendments والـ RAG كلهم بيشاوروا على جدول واحد.

```mermaid
erDiagram
  patients ||--o{ medical_records : "owns"
  doctors |o--o{ medical_records : "authored by"
  clinics |o--o{ medical_records : "recorded at"
  appointments |o--o{ medical_records : "from visit"
  medical_records |o--o| medical_records : "supersedes"
  medical_records ||--o| diagnoses : "is a"
  medical_records ||--o| lab_reports : "is a"
  lab_reports ||--|{ lab_results : "contains"
  medical_records ||--o| imaging_studies : "is a"
  medical_records ||--o| prescriptions : "is a"
  prescriptions ||--|{ prescription_items : "lists"
  medical_records ||--o| allergies : "is a"
  medical_records ||--o| medications : "is a"
  medical_records ||--o| clinical_notes : "is a"
  medical_records ||--o{ amendment_requests : "challenged by"
  medical_records ||--o{ record_files : "attaches"
  files ||--o{ record_files : "attached to"
  patients ||--o{ family_links : "links"
  patients ||--o{ family_history_entries : "reports"
```

| الجدول | الأعمدة | المفاتيح والـ constraints |
| --- | --- | --- |
| `medical_records` | patient\_id, type (`record_type`), scope (`record_scope`), occurred\_at, title, summary?, details\_enc?, source (`record_source`), sensitivity (`record_sensitivity`), status (`record_status`), doctor\_id?, clinic\_id?, appointment\_id?, supersedes\_id?, amendment\_reason?, verified\_by\_id?, verified\_at?, created\_by\_id, deleted\_at? | PK id · FK → patients, doctors, clinics, appointments · FK (supersedes\_id, patient\_id) → medical\_records · UQ supersedes\_id · UQ (id, patient\_id) و (id, patient\_id, scope) للـ composite FKs · CHECK amendment\_reason موجود لو supersedes\_id موجود · CHECK supersedes\_id <> id · CHECK summary فاضي لو sensitivity = RESTRICTED · IDX (patient\_id, occurred\_at) · IDX (patient\_id, scope, occurred\_at) |
| `diagnoses` | record\_id, name, icd10\_code?, clinical\_status (`diagnosis_status`), severity?, onset\_date? | PK/FK record\_id → medical\_records |
| `lab_reports` | record\_id, lab\_name?, collected\_at?, reported\_at? | PK/FK record\_id → medical\_records |
| `lab_results` | lab\_report\_id, patient\_id, test\_name, test\_code?, value\_numeric? (numeric), value\_text?, unit?, ref\_low?, ref\_high?, ref\_text?, flag (`lab_flag`), confirmed\_by\_patient, sort\_order | PK id · FK lab\_report\_id → lab\_reports · FK (lab\_report\_id, patient\_id) → medical\_records · FK → patients · IDX lab\_report\_id · IDX (patient\_id, test\_code) |
| `imaging_studies` | record\_id, modality (`imaging_modality`), body\_part?, study\_uid?, report\_text? | PK/FK record\_id → medical\_records |
| `prescriptions` | record\_id, prescriber\_doctor\_id?, issued\_at, valid\_until?, notes? | PK/FK record\_id → medical\_records · FK prescriber\_doctor\_id → doctors |
| `prescription_items` | prescription\_id, drug\_name, strength?, form?, dose?, route?, frequency?, duration\_days?, instructions? | PK id · FK prescription\_id → prescriptions |
| `allergies` | record\_id, allergen, category (`allergy_category`), reaction?, severity (`allergy_severity`), is\_active | PK/FK record\_id → medical\_records |
| `medications` | record\_id, drug\_name, dose?, frequency?, started\_on?, stopped\_on?, is\_active, prescription\_item\_id? | PK/FK record\_id → medical\_records · FK → prescription\_items |
| `clinical_notes` | record\_id, note\_text?, private\_note\_enc? | PK/FK record\_id → medical\_records |
| `amendment_requests` | record\_id, patient\_id, requested\_by\_id, reason, status (`amendment_status`), reviewed\_by\_id?, reviewed\_at?, resulting\_record\_id? | PK id · FK (record\_id, patient\_id) و (resulting\_record\_id, patient\_id) → medical\_records · FK → patients · FK requested\_by\_id, reviewed\_by\_id → users |
| `files` | owner\_user\_id, patient\_id?, clinic\_id?, bucket, storage\_key, original\_name?, mime\_type, size\_bytes (bigint), sha256, purpose (`file_purpose`), status (`file_status`), deleted\_at? | PK id · FK → users, patients, clinics · UQ (bucket, storage\_key) · UQ (id, patient\_id) للـ composite FKs · CHECK size\_bytes >= 0 · IDX patient\_id |
| `record_files` | record\_id, file\_id | PK (record\_id, file\_id) · FK → medical\_records · FK → files |
| `family_links` | patient\_id, relative\_patient\_id, relationship (`family_relationship`), proxy\_access (`proxy_access`), status (`link_status`), invited\_by\_id | PK id · FK patient\_id, relative\_patient\_id → patients · UQ (patient\_id, relative\_patient\_id) · CHECK patient\_id <> relative\_patient\_id |
| `family_history_entries` | patient\_id, relationship (`family_relationship`), condition\_name, icd10\_code?, notes?, created\_by\_id | PK id · FK → patients · IDX patient\_id |

- **التصحيح (`DATA-06`):** الصف القديم بياخد `status = SUPERSEDED` والجديد بيشاور عليه بـ `supersedes_id`. ده التحديث الوحيد المسموح على الصف القديم، وبيحصل جوه نفس الـ transaction.
- **التفاصيل محمية كمان:** الجداول الفرعية و `lab_results` و `prescription_items` و `record_files` مابيتعدلوش ومابيتمسحوش. فإيقاف دوا أو إن تشخيص خف بيبقى نسخة جديدة من السجل، وكده التاريخ بيبيّن إمتى وليه.
- **مفيش خلط بين مرضى:** التصحيح ونتيجة التحليل وطلب التعديل لازم يبقوا لنفس مريض السجل، والداتابيز بترفض غير كده.
- **`scope`** هو اللي الـ consent بيتقارن بيه. تشخيص نفسي مثلاً `type = DIAGNOSIS` بس `scope = MENTAL_HEALTH` و `sensitivity = RESTRICTED`، وتفاصيله في `details_enc` بدل `summary` (`PRIV-02`).
- **`lab_results.patient_id`** متكرر عن قصد، عشان سؤال زي "السكر عندي اتغير إزاي؟" يبقى query واحدة على `(patient_id, test_code)`.
- **الحساسية والأدوية الحالية** بتتقري من `allergies` و `medications` (`is_active = true`)، وكارت الطوارئ بيعرضها من هنا من غير ما يتنسخوا.
- **`family_links`** للأقارب اللي ليهم ملف على Atmen (الـ proxy والـ pedigree tree)، و **`family_history_entries`** للي مالهمش ملف ("والدي عنده سكر")، والاتنين بيطلّعوا الـ hereditary risk flags.

### 6. الـ Consent والطوارئ والـ Audit (Phase 3)

ده الـ domain اللي `assertConsent` والـ break-glass والـ audit log شغالين عليه. الـ consent بيتعمل لدكتور أو لعيادة، ومعاه قايمة scopes وتاريخ انتهاء.

```mermaid
erDiagram
  patients ||--o{ consents : "grants"
  doctors |o--o{ consents : "receives"
  clinics |o--o{ consents : "receives"
  users ||--o{ consents : "requests"
  patients ||--o| emergency_profiles : "has"
  doctors |o--o{ emergency_profiles : "verifies"
  patients ||--o{ emergency_contacts : "lists"
  patients ||--o{ break_glass_accesses : "opened on"
  users |o--o{ break_glass_accesses : "opens"
```

`audit_logs` مش في الرسمة لأنه مالوش أي FK (السبب تحت الجدول).

| الجدول | الأعمدة | المفاتيح والـ constraints |
| --- | --- | --- |
| `consents` | patient\_id, grantee\_type (`grantee_type`), grantee\_doctor\_id?, grantee\_clinic\_id?, requested\_by\_id, status (`consent_status`), scopes (`record_scope[]`), purpose?, requested\_duration\_days?, requested\_at, responded\_at?, starts\_at?, expires\_at?, revoked\_at?, revoked\_by\_id?, revoke\_reason?, deleted\_at? | PK id · FK → patients, doctors, clinics · FK requested\_by\_id, revoked\_by\_id → users · CHECK grantee واحد بس حسب grantee\_type · CHECK expires\_at > starts\_at · CHECK starts\_at و expires\_at موجودين لو status = ACTIVE · partial UQ (patient\_id, grantee\_doctor\_id) و (patient\_id, grantee\_clinic\_id) WHERE status IN ('REQUESTED','ACTIVE') AND deleted\_at IS NULL · IDX (grantee\_doctor\_id, status, expires\_at) · IDX (grantee\_clinic\_id, status, expires\_at) · IDX (patient\_id, status) |
| `emergency_profiles` | patient\_id, blood\_type?, resuscitation\_status (`resuscitation_status`), organ\_donor?, baseline\_conditions?, notes?, qr\_token\_hash, qr\_token\_enc, nfc\_tag\_id?, verified\_by\_doctor\_id?, verified\_at? | PK/FK patient\_id → patients · FK verified\_by\_doctor\_id → doctors · UQ qr\_token\_hash · UQ nfc\_tag\_id |
| `emergency_contacts` | patient\_id, name, relationship, phone\_enc, priority | PK id · FK → patients · IDX patient\_id |
| `break_glass_accesses` | patient\_id, accessor\_user\_id?, accessor\_name?, accessor\_license?, method (`break_glass_method`), reason, started\_at, expires\_at, ip?, user\_agent?, review\_status (`review_status`), reviewed\_by\_id?, reviewed\_at?, review\_notes? | PK id · FK → patients · FK accessor\_user\_id, reviewed\_by\_id → users · CHECK expires\_at > started\_at · CHECK accessor\_user\_id أو accessor\_name موجود · IDX (patient\_id, started\_at) · IDX review\_status |
| `audit_logs` | created\_at, actor\_user\_id?, actor\_role?, action (`audit_action`), patient\_id?, clinic\_id?, resource\_type, resource\_id?, ip (inet)?, user\_agent?, metadata (jsonb), prev\_hash?, hash? | PK (id, created\_at) · مفيش FKs · partitioned شهرياً على created\_at · trigger بيرفض UPDATE و DELETE · IDX (patient\_id, created\_at) · IDX (actor\_user\_id, created\_at) · مفيش updated\_at |

- **الـ consent بيتقفل وقت الطلب** مش بالـ cron: `assertConsent` بيتأكد من `status = ACTIVE` و `expires_at > now()` وإن الـ scope جوه `scopes` (`AUTHZ-03`، `JOB-03`).
- **الـ consent المنتهي** بيفضل `ACTIVE` في الداتابيز لحد ما حالته تتغيّر، فالـ consent service لازم يخليه `EXPIRED` الأول قبل ما يعمل طلب جديد لنفس الدكتور، وإلا الـ partial unique هيرفضه.
- **`audit_logs` مالوش FKs** عن قصد: السجل لازم يفضل زي ما هو حتى لو الـ user أو المريض اتقفل، والـ FK على جدول partitioned كبير بيبطّأ كل insert.
- **الـ PK فيه `created_at`** لأن Postgres بيشترط إن الـ partition key يبقى جزء من أي primary key أو unique على جدول partitioned.
- **`break_glass_accesses`** بيقبل accessor من غير حساب (مسعف عمل scan للـ QR)، فـ `accessor_name` و `accessor_license` بيتكتبوا ساعتها. الوصول بيدي الـ Emergency Profile بس وبينتهي عند `expires_at` (`AUDIT-07`، `AUDIT-08`).
- **الـ QR** بيحمل token عشوائي. بنحفظ الـ hash بتاعه عشان نلاقي الكارت بعد الـ scan، ونسخة متشفّرة (`qr_token_enc`) عشان المريض يقدر يشوف الـ QR بتاعه تاني. لو الداتابيز اتسرّبت من غير الـ encryption key، محدش يقدر يطلّع منها QR شغال.

### 7. الـ AI (Phase 4)

الـ RAG بيقرا من `document_chunks` بس، وكل chunk متعلّم بـ `patient_id` و `scope`، فالفلتر بالـ consent بيتعمل جوه الـ query نفسه قبل ما أي داتا توصل للـ LLM (`AUTHZ-04`). أي فعل بيقترحه الـ agent بيتحفظ proposal ومابيتنفذش غير لما الـ user يضغط تأكيد (`AI-05`).

```mermaid
erDiagram
  medical_records ||--o{ document_chunks : "split into"
  patients ||--o{ document_chunks : "belongs to"
  files ||--o{ document_analyses : "analyzed"
  document_analyses |o--o| medical_records : "creates"
  users ||--o{ ai_conversations : "starts"
  patients |o--o{ ai_conversations : "about"
  ai_conversations ||--|{ ai_messages : "contains"
  ai_messages ||--o{ ai_citations : "cites"
  medical_records ||--o{ ai_citations : "cited"
  document_chunks |o--o{ ai_citations : "from chunk"
  ai_messages ||--o{ ai_action_proposals : "proposes"
```

| الجدول | الأعمدة | المفاتيح والـ constraints |
| --- | --- | --- |
| `document_chunks` | patient\_id, record\_id, scope (`record_scope`), chunk\_index, content, embedding (`vector(1024)`), embedding\_model, token\_count | PK id · FK → patients · FK (record\_id, patient\_id, scope) → medical\_records (cascade) · UQ (record\_id, chunk\_index) · IDX (patient\_id, scope) · HNSW على embedding |
| `document_analyses` | patient\_id, file\_id, status (`analysis_status`), model, extracted (jsonb), summary\_ar?, summary\_en?, abnormal\_count, needs\_doctor, result\_record\_id?, confirmed\_at?, error\_code? | PK id · FK → patients · FK (file\_id, patient\_id) → files · FK (result\_record\_id, patient\_id) → medical\_records · IDX (patient\_id, status) |
| `ai_conversations` | user\_id, mode (`ai_mode`), subject\_patient\_id?, clinic\_id?, title? | PK id · FK → users · FK subject\_patient\_id → patients · FK → clinics · IDX (user\_id, created\_at) |
| `ai_messages` | conversation\_id, role (`ai_message_role`), content, model?, prompt\_version?, retrieved\_chunk\_ids (uuid\[\]), latency\_ms?, tokens\_in?, tokens\_out?, is\_emergency\_redirect, safety\_flags (jsonb)?, rating? | PK id · FK → ai\_conversations (cascade) · IDX (conversation\_id, created\_at) |
| `ai_citations` | message\_id, record\_id, chunk\_id? | PK id · FK → ai\_messages (cascade) · FK → medical\_records · FK → document\_chunks (set null) · UQ (message\_id, record\_id) |
| `ai_action_proposals` | message\_id, user\_id, action\_type (`ai_action_type`), payload (jsonb), status (`proposal_status`), idempotency\_key, expires\_at, confirmed\_at?, executed\_at?, result\_ref? | PK id · FK → ai\_messages (cascade) · FK → users · UQ idempotency\_key · IDX (user\_id, status) |

- **الـ `scope` في `document_chunks`** لازم يبقى نفس `scope` السجل ونفس المريض، والداتابيز بترفض غير كده. لو chunk اتكتب عليه scope غلط، الـ AI ممكن يوري دكتور حاجة المريض ماوافقش عليها.
- **الـ citations في جدول لوحدها** عشان السيرفر يتأكد إن كل citation طالعة من chunk اتبعت فعلاً (`AI-02`)، والـ UI يفتح السجل نفسه من `record_id`.
- **مؤشرات الـ AI Governance** (الـ model، الـ chunks، الـ latency، التقييم) أعمدة في `ai_messages`، فلوحة الأدمن بتقرا الأرقام من غير ما تفتح نص الرسايل (`AI-09`).
- **`document_chunks.content`** نص طبي مش متشفّر، لأن التشخيصات والتحاليل مش متشفّرة أصلاً (`PRIV-02`). السجلات اللي `sensitivity = RESTRICTED` مابتتعملهاش chunks.
- **الـ Python service** بيكتب في `document_chunks` و `document_analyses` بس، ومالوش صلاحية كتابة على الجداول الطبية (`ARCH-07`). السجل النهائي بيتعمل من Next.js بعد ما المريض يأكد القيم (`AI-08`).

### 8. الفلوس (Phase 5)

الفاتورة هي المركز: الدفع والـ refund بيتسجلوا عليها، وبعد ما تتدفع مابتتعدلش (`PAY-05`). حالة الدفع الأونلاين بتتغير من الـ webhook بس.

```mermaid
erDiagram
  clinics ||--o{ clinic_services : "offers"
  clinics ||--o{ invoices : "issues"
  appointments |o--o| invoices : "billed by"
  patients |o--o{ invoices : "pays"
  clinic_patients |o--o{ invoices : "pays"
  invoices ||--|{ invoice_items : "lists"
  clinic_services |o--o{ invoice_items : "for"
  invoices ||--o{ payments : "paid by"
  invoices ||--o{ refunds : "refunded by"
  payments |o--o{ refunds : "reverses"
  clinics ||--o{ expenses : "spends"
  clinic_members |o--o{ expenses : "salary of"
```

| الجدول | الأعمدة | المفاتيح والـ constraints |
| --- | --- | --- |
| `clinic_services` | clinic\_id, name\_ar, name\_en, price\_piasters, duration\_minutes, visit\_type?, is\_active | PK id · FK → clinics · UQ (clinic\_id, id) للـ composite FKs · CHECK price\_piasters >= 0 · CHECK duration\_minutes > 0 |
| `invoices` | clinic\_id, branch\_id?, patient\_id?, clinic\_patient\_id?, appointment\_id?, number, status (`invoice_status`), subtotal\_piasters, discount\_piasters, total\_piasters, paid\_piasters, currency, issued\_at?, due\_at?, paid\_at?, created\_by\_id, deleted\_at? | PK id · FK → clinics, patients · FK بالـ clinic\_id → clinic\_branches, clinic\_patients, appointments · UQ (clinic\_id, number) · partial UQ appointment\_id · CHECK المبالغ >= 0 · IDX (clinic\_id, status) · IDX (clinic\_id, issued\_at) |
| `invoice_items` | invoice\_id, clinic\_id, service\_id?, description, quantity, unit\_price\_piasters, total\_piasters | PK id · FK → clinics · FK بالـ clinic\_id → invoices, clinic\_services · CHECK quantity > 0 والمبالغ >= 0 |
| `payments` | invoice\_id, clinic\_id, method (`payment_method`), provider\_payment\_id?, amount\_piasters, status (`payment_status`), idempotency\_key?, paid\_at?, received\_by\_id? | PK id · FK → clinics · FK (clinic\_id, invoice\_id) → invoices · FK received\_by\_id → users · UQ (method, provider\_payment\_id) · UQ idempotency\_key · CHECK amount\_piasters > 0 |
| `refunds` | invoice\_id, payment\_id?, clinic\_id, amount\_piasters, reason, provider\_refund\_id?, status (`payment_status`), created\_by\_id | PK id · FK → clinics · FK (clinic\_id, invoice\_id) → invoices · FK (invoice\_id, payment\_id) → payments · CHECK amount\_piasters > 0 |
| `expenses` | clinic\_id, branch\_id?, category (`expense_category`), amount\_piasters, spent\_on (date), member\_id?, note?, created\_by\_id | PK id · FK → clinics · FK (clinic\_id, branch\_id) → clinic\_branches · FK (clinic\_id, member\_id) → clinic\_members · CHECK amount\_piasters > 0 · IDX (clinic\_id, spent\_on) |
| `webhook_events` | provider (`payment_method`), event\_id, type, payload (jsonb), received\_at, processed\_at?, error\_code? | PK id · UQ (provider, event\_id) |

- الحجز المدفوع بيعمل الميعاد والفاتورة في نفس الـ transaction (`DATA-18`)، والمبلغ بيتحسب من `clinic_services.price_piasters` أو سعر الدكتور على السيرفر (`PAY-04`).
- `UQ (provider, event_id)` في `webhook_events` هو اللي بيخلّي الـ webhook idempotent (`PAY-03`). الـ payload بيتحفظ من غير بيانات الفاتورة الشخصية.
- تقارير الـ Finance (إيرادات، مصروفات، صافي ربح) بتتحسب بـ SQL من `payments` و `refunds` و `expenses` (`DATA-16`).

### 9. الإشعارات والإعدادات (Phase 5)

```mermaid
erDiagram
  users ||--o{ notifications : "receives"
  users ||--o{ notification_preferences : "sets"
  users |o--o{ system_settings : "updated by"
```

| الجدول | الأعمدة | المفاتيح والـ constraints |
| --- | --- | --- |
| `notifications` | user\_id, type (`notification_type`), channel (`notification_channel`), title, body, data (jsonb), status (`notification_status`), dedupe\_key?, sent\_at?, read\_at? | PK id · FK → users · UQ dedupe\_key · IDX (user\_id, read\_at, created\_at) |
| `notification_preferences` | user\_id, type (`notification_type`), channel (`notification_channel`), enabled | PK (user\_id, type, channel) · FK → users |
| `system_settings` | key, value (jsonb), updated\_by\_id? | PK key · FK updated\_by\_id → users |

- `dedupe_key` (زي `reminder:<appointment_id>:24h`) بيمنع إن نفس التذكير يتبعت مرتين لو الـ job اتشغل مرتين (`JOB-01`). نص رسالة WhatsApp مافيهوش تفاصيل طبية (`JOB-05`).
- أنواع الأمان والـ break-glass ماينفعش تتقفل من `notification_preferences` (`JOB-06`)، وده بيتطبق في الـ service.
- `system_settings` فيها إعدادات الأدمن زي مستوى صرامة سياسة الـ AI ومدة الـ break-glass.

## الـ Enums

كل الحالات والأنواع اللي في الـ mapping، كـ Postgres enums (`DATA-08`). أي قيمة جديدة بتتضاف بـ migration.

| Enum | القيم | بيستخدمه |
| --- | --- | --- |
| `user_role` | PATIENT, DOCTOR, CLINIC\_OWNER, CLINIC\_STAFF, ADMIN | users |
| `account_status` | PENDING, APPROVED, REJECTED, SUSPENDED | users |
| `locale` | ar, en | users |
| `sex` | MALE, FEMALE | patients, clinic\_patients |
| `blood_type` | A\_POS, A\_NEG, B\_POS, B\_NEG, AB\_POS, AB\_NEG, O\_POS, O\_NEG | patients, emergency\_profiles |
| `governorate` | المحافظات الـ 27 (CAIRO, GIZA, ALEXANDRIA, ...) | patients, areas |
| `verification_status` | PENDING, APPROVED, REJECTED, REVOKED | doctors, clinics, verification\_requests |
| `verification_subject` | DOCTOR, CLINIC | verification\_requests |
| `clinic_member_role` | OWNER, DOCTOR, STAFF | clinic\_members, clinic\_invitations |
| `invitation_status` | PENDING, ACCEPTED, REJECTED | clinic\_invitations |
| `member_status` | INVITED, ACTIVE, REMOVED | clinic\_members |
| `link_status` | PENDING, ACTIVE, REVOKED | clinic\_patients, family\_links |
| `subscription_status` | TRIALING, ACTIVE, PAST\_DUE, CANCELLED, EXPIRED | clinic\_subscriptions |
| `task_status` | TODO, IN\_PROGRESS, DONE | clinic\_tasks |
| `task_priority` | LOW, MEDIUM, HIGH | clinic\_tasks |
| `visit_type` | IN\_CLINIC, TELEHEALTH | availability\_rules, appointments, clinic\_services |
| `exception_type` | TIME\_OFF, EXTRA\_HOURS | availability\_exceptions |
| `appointment_status` | REQUESTED, CONFIRMED, CHECKED\_IN, IN\_PROGRESS, COMPLETED, CANCELLED, DECLINED, NO\_SHOW | appointments |
| `calendar_event_status` | CONFIRMED, TENTATIVE, CANCELLED | calendar\_events |
| `booking_source` | PATIENT\_APP, AI\_AGENT, CLINIC\_DESK, DOCTOR | appointments |
| `urgency_level` | ROUTINE, SOON, URGENT | appointments |
| `record_type` | VISIT\_NOTE, DIAGNOSIS, LAB\_REPORT, IMAGING, PRESCRIPTION, ALLERGY, MEDICATION | medical\_records |
| `record_scope` | VISITS, DIAGNOSES, LABS, IMAGING, PRESCRIPTIONS, MEDICATIONS, ALLERGIES, FAMILY\_HISTORY, MENTAL\_HEALTH | medical\_records, consents, document\_chunks |
| `record_source` | DOCTOR, CLINIC, PATIENT\_UPLOAD, AI\_EXTRACTED | medical\_records |
| `record_sensitivity` | NORMAL, RESTRICTED | medical\_records |
| `record_status` | ACTIVE, SUPERSEDED, ENTERED\_IN\_ERROR | medical\_records |
| `diagnosis_status` | ACTIVE, CHRONIC, RESOLVED | diagnoses |
| `lab_flag` | NORMAL, LOW, HIGH, CRITICAL\_LOW, CRITICAL\_HIGH, ABNORMAL | lab\_results |
| `imaging_modality` | XRAY, CT, MRI, ULTRASOUND, MAMMOGRAPHY, OTHER | imaging\_studies |
| `allergy_category` | DRUG, FOOD, ENVIRONMENT, OTHER | allergies |
| `allergy_severity` | MILD, MODERATE, SEVERE, LIFE\_THREATENING | allergies |
| `amendment_status` | OPEN, ACCEPTED, REJECTED | amendment\_requests |
| `file_purpose` | LAB\_REPORT, IMAGING, PRESCRIPTION, MEDICAL\_DOCUMENT, LICENSE, AVATAR, CLINIC\_LOGO | files |
| `file_status` | PENDING\_UPLOAD, READY, REJECTED | files |
| `family_relationship` | PARENT, CHILD, SIBLING, SPOUSE, GRANDPARENT, GRANDCHILD, OTHER | family\_links, family\_history\_entries |
| `proxy_access` | NONE, VIEW, MANAGE | family\_links |
| `grantee_type` | DOCTOR, CLINIC | consents |
| `consent_status` | REQUESTED, ACTIVE, REJECTED, REVOKED, EXPIRED | consents |
| `resuscitation_status` | FULL\_CODE, DNR, UNKNOWN | emergency\_profiles |
| `break_glass_method` | QR, NFC, IN\_APP | break\_glass\_accesses |
| `review_status` | PENDING\_REVIEW, JUSTIFIED, UNJUSTIFIED | break\_glass\_accesses |
| `audit_action` | RECORD\_VIEWED, RECORD\_CREATED, RECORD\_AMENDED, RECORD\_EXPORTED, FILE\_URL\_ISSUED, AI\_QUERY, CONSENT\_REQUESTED, CONSENT\_GRANTED, CONSENT\_REJECTED, CONSENT\_REVOKED, ROLE\_CHANGED, ACCOUNT\_SUSPENDED, BREAK\_GLASS\_OPENED, LOGIN\_SUCCEEDED, LOGIN\_FAILED | audit\_logs |
| `analysis_status` | QUEUED, PROCESSING, NEEDS\_REVIEW, CONFIRMED, FAILED | document\_analyses |
| `ai_mode` | PATIENT\_ASSISTANT, DOCTOR\_ASSISTANT, BOOKING\_AGENT, CLINIC\_ASSISTANT | ai\_conversations |
| `ai_message_role` | USER, ASSISTANT, TOOL | ai\_messages |
| `ai_action_type` | BOOK\_APPOINTMENT, CANCEL\_APPOINTMENT, RESCHEDULE\_APPOINTMENT, SEND\_REMINDER | ai\_action\_proposals |
| `proposal_status` | PROPOSED, CONFIRMED, REJECTED, EXECUTED, FAILED, EXPIRED | ai\_action\_proposals |
| `invoice_status` | DRAFT, ISSUED, PARTIALLY\_PAID, PAID, VOID | invoices |
| `payment_method` | CASH, CARD\_POS, PAYMOB, STRIPE | payments, webhook\_events |
| `payment_status` | PENDING, SUCCEEDED, FAILED, CANCELLED | payments, refunds |
| `expense_category` | RENT, SALARY, SUPPLIES, UTILITIES, EQUIPMENT, MARKETING, OTHER | expenses |
| `notification_type` | APPOINTMENT, CONSENT, PAYMENT, AI, SECURITY, BREAK\_GLASS, SYSTEM | notifications, notification\_preferences |
| `notification_channel` | IN\_APP, EMAIL, SMS, WHATSAPP | notifications, notification\_preferences |
| `notification_status` | QUEUED, SENT, FAILED, READ | notifications |

الـ `record_type` بيحدد الجدول الفرعي: VISIT\_NOTE ← clinical\_notes، DIAGNOSIS ← diagnoses، LAB\_REPORT ← lab\_reports، IMAGING ← imaging\_studies، PRESCRIPTION ← prescriptions، ALLERGY ← allergies، MEDICATION ← medications.

## الحاجات اللي بتتكتب SQL في الـ migrations

Prisma مابيدعمش الحاجات دي، فبتتكتب SQL جوه migration معمولة بـ `--create-only`، ومع كل واحدة comment بيشرحها (`DATA-11`). أي migration فيها حاجة من دول محتاجة review من Steven أو Youssef (`DATA-12`).

### منع الحجز المزدوج

```sql
-- A doctor can't have two active appointments that overlap.
-- ends_at already includes the buffer (TIME-02).
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE appointments
  ADD CONSTRAINT no_overlapping_appointments
  EXCLUDE USING gist (
    doctor_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  )
  WHERE (status IN ('REQUESTED', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS')
         AND deleted_at IS NULL);
```

الـ constraint ده (زي `TIME-01`) شامل `CHECKED_IN` و `IN_PROGRESS`. من غيرهم، أول ما المريض يعمل check-in ميعاده بيخرج من الحماية وحد تاني يقدر يحجز نفس الوقت.

لو حجزين متداخلين اتبعتوا في نفس اللحظة، واحد بس بيتحفظ. التاني غالباً بيرجع exclusion violation (`23P01`)، وأحياناً deadlock (`40P01`، وبيظهر في Prisma كـ `P2034`). الـ booking service لازم يتعامل مع الاتنين (`TIME-04`).

### الـ Audit log: partitions و insert-only

```sql
-- Partitioned by month on created_at (AUDIT-04).
-- The partition key must be part of the primary key.
CREATE TABLE audit_logs (
  id            uuid           NOT NULL,
  created_at    timestamptz(3) NOT NULL DEFAULT now(),
  actor_user_id uuid,
  actor_role    user_role,
  action        audit_action   NOT NULL,
  patient_id    uuid,
  clinic_id     uuid,
  resource_type text           NOT NULL,
  resource_id   uuid,
  ip            inet,
  user_agent    text,
  metadata      jsonb          NOT NULL DEFAULT '{}',
  prev_hash     text,
  hash          text,
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

CREATE INDEX ON audit_logs (patient_id, created_at);
CREATE INDEX ON audit_logs (actor_user_id, created_at);

-- Insert-only, enforced by the database (AUDIT-03).
CREATE FUNCTION forbid_audit_change() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is insert-only';
END;
$$;

CREATE TRIGGER audit_logs_insert_only
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION forbid_audit_change();

-- The app's DB user can only add and read rows. Also stops TRUNCATE, which the trigger can't.
REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM CURRENT_USER;

-- create_audit_log_partition(day) creates the month's table and locks it the same way.
-- The migration calls it for this month and the next two.
SELECT create_audit_log_partition('2026-12-01');

-- Catches entries of a month without a table.
CREATE TABLE audit_logs_default PARTITION OF audit_logs DEFAULT;
```

- الـ partition بتاع الشهر الجاي بيتعمل من الـ cron الشهري (`JOB-04`) بنفس الـ function. كل partition لازم يتقفل لوحده، لأن صلاحيات `audit_logs` مابتنتقلش للـ partitions لو حد استخدمها مباشرةً.
- `audit_logs_default` المفروض يفضل فاضي. لو الـ cron ماشتغلش الـ entries بتروح له بدل ما التطبيق يقف. بس طول ما فيه entries لشهر معيّن، الـ partition بتاع الشهر ده مش هيتعمل، فالـ job لازم ينبّه لو لقاه مش فاضي.
- الـ app والـ migrations بيستخدموا نفس الـ user (`prisma`) وهو صاحب الجدول، فالقفل ده بيحمي من الغلط ومن الـ SQL injection، مش من حد معاه تحكم كامل في الـ user. فصل الـ user بتاع الـ app عن بتاع الـ migrations يتعمل مع إعداد الـ production.

### Partial unique indexes

```sql
-- One open consent per patient and grantee (DATA-05 soft delete aware).
CREATE UNIQUE INDEX consents_one_open_per_doctor
  ON consents (patient_id, grantee_doctor_id)
  WHERE status IN ('REQUESTED', 'ACTIVE') AND deleted_at IS NULL
        AND grantee_doctor_id IS NOT NULL;

CREATE UNIQUE INDEX consents_one_open_per_clinic
  ON consents (patient_id, grantee_clinic_id)
  WHERE status IN ('REQUESTED', 'ACTIVE') AND deleted_at IS NULL
        AND grantee_clinic_id IS NOT NULL;

CREATE UNIQUE INDEX clinic_patients_one_link
  ON clinic_patients (clinic_id, patient_id) WHERE patient_id IS NOT NULL;

CREATE UNIQUE INDEX clinic_branches_one_main
  ON clinic_branches (clinic_id) WHERE is_main;

CREATE UNIQUE INDEX clinic_subscriptions_one_active
  ON clinic_subscriptions (clinic_id) WHERE status = 'ACTIVE';

CREATE UNIQUE INDEX invoices_one_per_appointment
  ON invoices (appointment_id)
  WHERE appointment_id IS NOT NULL AND deleted_at IS NULL;
```

### CHECK constraints

```sql
ALTER TABLE appointments
  ADD CONSTRAINT appointments_has_patient
    CHECK (patient_id IS NOT NULL OR clinic_patient_id IS NOT NULL),
  ADD CONSTRAINT appointments_valid_range CHECK (ends_at > starts_at);

ALTER TABLE consents
  ADD CONSTRAINT consents_one_grantee CHECK (
    (grantee_type = 'DOCTOR' AND grantee_doctor_id IS NOT NULL AND grantee_clinic_id IS NULL)
    OR (grantee_type = 'CLINIC' AND grantee_clinic_id IS NOT NULL AND grantee_doctor_id IS NULL)
  );

ALTER TABLE doctor_reviews
  ADD CONSTRAINT doctor_reviews_rating CHECK (rating BETWEEN 1 AND 5);
```

باقي الـ CHECKs اللي في جداول الـ mapping بتتكتب بنفس الطريقة.

### pgvector

```sql
CREATE INDEX document_chunks_embedding_hnsw
  ON document_chunks USING hnsw (embedding extensions.vector_cosine_ops);
```

- الـ extension في schema اسمها `extensions` ومش في الـ `search_path`، فأي query لازم تكتب الاسم كامل: `embedding OPERATOR(extensions.<=>) $1::extensions.vector`.
- في `schema.prisma` العمود بيتكتب `embedding Unsupported("vector(1024)")`، والـ queries بتاعته بتتكتب TypedSQL أو raw SQL. الـ 1024 هو بُعد الـ embedding model اللي اخترناه (BGE-M3).
- الـ index مكتوب في `schema.prisma` كـ `@@index([embedding], map: "document_chunks_embedding_hnsw")`. من غير السطر ده، Prisma هيمسحه في أول migration جديدة.

### منع تعديل السجل الطبي

```sql
-- Refuses DELETE, and any UPDATE that changes a column not listed in the arguments (DATA-06).
CREATE FUNCTION forbid_medical_content_change() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION '% rows are never deleted', TG_TABLE_NAME;
  END IF;
  IF to_jsonb(NEW) - TG_ARGV IS DISTINCT FROM to_jsonb(OLD) - TG_ARGV THEN
    RAISE EXCEPTION '% content never changes; add a corrected record instead', TG_TABLE_NAME;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER medical_records_no_edit BEFORE UPDATE OR DELETE ON medical_records
  FOR EACH ROW EXECUTE FUNCTION forbid_medical_content_change(
    'status', 'verified_by_id', 'verified_at', 'deleted_at', 'updated_at');

-- The same on every table with a record's details, where only updated_at may change.
CREATE TRIGGER diagnoses_no_edit BEFORE UPDATE OR DELETE ON diagnoses
  FOR EACH ROW EXECUTE FUNCTION forbid_medical_content_change('updated_at');
```

`DATA-06` مش بيطلب trigger، بس بيخلّي القاعدة دي ماتتكسرش حتى لو حد نسيها في الكود.

## قرارات مفتوحة

النقط دي محتاجة رد من الفريق قبل أول migration، لأن كل واحدة منها بتغيّر شكل جدول أو قاعدة.

| الموضوع | المشكلة | الاقتراح | مين يقرر |
| --- | --- | --- | --- |
| الـ login بالموبايل | الـ phone plugin بتاع Better Auth بيحفظ الرقم من غير تشفير، و `PRIV-03` بيقول متشفّر + blind index | اتحسم 2026-12-12 (`decisions.md` #1): الـ login بالإيميل بس، والموبايل متشفّر ويُستخدم للـ OTP. الـ login بالموبايل متأجل | Steven |
| دكتور عنده عيادة خاصة | الـ role بتاعه DOCTOR، بس محتاج يدير فلوس ومواعيد عيادة | اتحسم 2026-12-12 (`decisions.md` #2): يسجّل العيادة من الـ Doctor Portal، ويبقى `clinic_members.member_role = OWNER` من غير ما الـ `users.role` يتغير | الفريق |
| حالات الـ exclusion constraint | `TIME-01` فيه REQUESTED و CONFIRMED بس | اتحسم 2026-12-12 (`decisions.md` #3): ضفنا CHECKED\_IN و IN\_PROGRESS، والقاعدة اتحدّثت في الـ Engineering Rules | Steven أو Youssef |
| Prisma والـ partitions | Prisma مابيدعمش partitioning، وممكن `migrate dev` يشوف الـ partitions كـ drift | اتجرّب في task 1.5 (`decisions.md` #13): مفيش drift، فـ `audit_logs` فاضل في الـ schema عادي | Youssef |
| الـ embedding model | بيحدد `vector(n)`، وتغييره بعدين معناه re-embedding لكل الـ chunks | اتحسم 2026-12-12 (`decisions.md` #6): BGE-M3 جوه خدمة الـ Python، و `vector(1024)` | Paula و John |
| مزوّد الـ telehealth | `video_sessions.provider` محتاج خدمة محددة للفيديو المشفّر | يتاخد قرار قبل شاشة Video visit في Phase 4 | Marc |
| حجز الأوض | مفيش حاجة بتمنع دكتورين ياخدوا نفس الأوضة في نفس الوقت | اتحسم 2026-12-12 (`decisions.md` #4): متأجل، والـ UI بيعرض تحذير بس | الفريق |

بعد ما القرارات دي تتاخد، الخطوة الجاية هي كتابة `schema.prisma` وأول migration من الوثيقة دي.
