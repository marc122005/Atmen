# Atmen | أطمن — Engineering Rules

Dec 8, 2026 · @Marc Amgad

## مقدمة

الوثيقة دي هي القواعد الهندسية الملزمة لكل الفريق في كتابة كود Atmen. أي Pull Request بيخالف قاعدة **إلزامية** مايتعملوش merge.

المنصة بتتعامل مع بيانات طبية حساسة لمرضى حقيقيين، فالأولوية دايماً بالترتيب ده: **الأمان والخصوصية**، بعدها **صحة البيانات**، بعدها **سهولة الاستخدام**، وفي الآخر **السرعة**.

### معنى الكلمات

| الكلمة | المعنى |
| --- | --- |
| **إلزامي** | لازم يتنفذ. الـ reviewer يرفض الـ PR لو مش متنفذ. |
| **مُفضّل** | الطريقة الافتراضية. ينفع تخالفها بسبب مكتوب في الـ PR. |
| **ممنوع** | عمره ما يحصل، ومفيش استثناءات. |

كل قاعدة ليها كود (زي `AUTH-03`) عشان تقدروا تشيروا ليها في الـ code review.

### الـ Stack المعتمد

Next.js app واحدة (T3) في repo واحدة، زي ما هو مكتوب في الـ Project Plan:

| الطبقة | التقنية |
| --- | --- |
| Framework | Next.js (App Router) + React + TypeScript |
| UI | Tailwind CSS + shadcn/ui |
| API | tRPC + Zod |
| Database | PostgreSQL + Prisma + pgvector |
| Auth | Better Auth |
| Client data | TanStack Query + React Hook Form + Zustand |
| Storage | Supabase Storage / S3 |
| Cache & rate limit | Redis (Upstash) |
| Payments | Paymob / Stripe |
| AI | AI SDK داخل Next.js للـ agents + خدمة Python (FastAPI) للـ RAG وتحليل المستندات |
| Testing | Vitest + Playwright |
| Hosting & monitoring | Vercel + Managed PostgreSQL + Sentry |

أي تغيير في الـ stack أو إضافة مكتبة كبيرة محتاجة موافقة الفريق ويتسجل في الوثيقة دي.

## 1. Architecture وتنظيم الكود

الـ app واحدة، بس كل portal وكل domain ليه مكانه الواضح. الكود اللي بيلمس الداتابيز عمره ما يبقى في الـ client.

```
src/
├── app/
│   ├── (public)/          → landing, auth
│   ├── (patient)/         → Patient Portal
│   ├── (doctor)/          → Doctor Portal
│   ├── (clinic)/          → Clinic Portal
│   ├── (admin)/           → Admin Console
│   └── api/               → trpc, auth, health, webhooks, cron
├── server/
│   ├── api/routers/       → tRPC router لكل domain
│   ├── api/trpc.ts        → context + procedures + middlewares
│   ├── services/          → business logic (booking, consent, billing…)
│   ├── auth.ts            → Better Auth config
│   ├── db.ts              → Prisma client
│   └── lib/               → encryption, audit, storage, ratelimit
├── components/
│   ├── ui/                → shadcn/ui (مايتعدلش إلا للـ tokens)
│   └── <domain>/          → components خاصة بكل domain
├── lib/                   → utils مشتركة بين client و server
├── schemas/               → Zod schemas مشتركة (forms + API)
└── messages/              → ترجمات ar / en
```

1. **`ARCH-01` إلزامي:** أي كود بيستخدم Prisma أو secrets أو `node:crypto` يبقى جوه `src/server/` بس، وأول سطر فيه `import "server-only"`.
2. **`ARCH-02` إلزامي:** الـ routers تبقى رفيعة: تعمل validate وتنادي service. الـ business logic كلها في `server/services/` عشان تتعملها tests من غير tRPC.
3. **`ARCH-03` إلزامي:** كل portal في route group لوحده وليه `layout.tsx` بيتأكد من الـ role على السيرفر قبل ما يعرض أي حاجة.
4. **`ARCH-04` مُفضّل:** Server Components هي الافتراضي. `"use client"` بس للـ components اللي فيها state أو events.
5. **`ARCH-05` إلزامي:** الـ Zod schema بتتكتب مرة واحدة في `src/schemas/` ويستخدمها الـ form والـ tRPC procedure مع بعض.
6. **`ARCH-06` ممنوع:** import من portal لـ portal تاني (مثلاً `(doctor)` يعمل import من `(clinic)`). الحاجة المشتركة تتنقل لـ `components/` أو `lib/`.
7. **`ARCH-07` إلزامي:** خدمة الـ AI بتاعة Python بتتكلم مع Next.js بـ HTTP عن طريق endpoints مخصوصة ليها، محمية بـ secret مشترك، ومابتوصلش للداتابيز بصلاحيات كتابة على الجداول الطبية.

## 2. TypeScript وجودة الكود

الـ compiler هو أول reviewer. كل حاجة يقدر يمسكها قبل الـ runtime لازم يمسكها.

1. **`CODE-01` إلزامي:** `strict: true` و `noUncheckedIndexedAccess: true` في `tsconfig`، ومحدش يقفلهم.
2. **`CODE-02` ممنوع:** `any`، و `@ts-ignore`، و `as` لتجاوز الـ types. لو مفيش حل تاني: `@ts-expect-error` ومعاه سطر بيشرح السبب.
3. **`CODE-03` إلزامي:** الـ CI يشغّل `typecheck` و `lint` و `test` على كل PR، وأي واحد فيهم يفشل يمنع الـ merge.
4. **`CODE-04` إلزامي:** Prettier + ESLint بإعدادات واحدة للكل، والـ formatting بيتعمل أوتوماتيك قبل الـ commit.
5. **`CODE-05` إلزامي:** التسمية:
   - الفايلات والفولدرات: `kebab-case`
   - الـ components والـ types: `PascalCase`
   - الـ functions والمتغيرات: `camelCase`
   - الـ constants: `UPPER_SNAKE_CASE`
   - الـ booleans تبدأ بـ `is` / `has` / `can`
6. **`CODE-06` إلزامي:** الكود والـ comments والـ commit messages بالإنجليزي. الـ UI بس هو اللي عربي وإنجليزي.
7. **`CODE-07` مُفضّل:** function واحدة = مسؤولية واحدة. الـ function اللي عدّت 50 سطر أو الـ component اللي عدّى 200 سطر يتقسم.
8. **`CODE-08` ممنوع:** `console.log` في الكود اللي بيتعمله merge. استخدموا الـ logger بتاع المشروع (شوف `PRIV-04`).
9. **`CODE-09` إلزامي:** الأرقام والنصوص الثابتة المهمة (مدة الجلسة، حجم الملف، مدة الـ signed URL) تبقى constants في مكان واحد، مش مكتوبة جوه الكود.
10. **`CODE-10` مُفضّل:** أي مكتبة جديدة تتضاف بعد ما تتأكدوا إنها maintained، وحجمها معقول، والـ license بتاعها تسمح.

## 3. الـ API (tRPC) والـ Validation

أي داتا جاية من برّه السيرفر مش موثوقة لحد ما Zod يتأكد منها، حتى لو جاية من الـ frontend بتاعنا.

1. **`API-01` إلزامي:** كل procedure ليها `.input()` بـ Zod schema، حتى لو الـ input فاضي.
2. **`API-02` إلزامي:** الـ procedures بتتبني من الـ base procedures دي بس، ومحدش يعمل check للـ auth بإيده جوه procedure:
   - `publicProcedure`: صفحات عامة بس (البحث عن دكاترة، health)
   - `protectedProcedure`: أي user عامل login
   - `roleProcedure([...roles])`: بيتأكد من الـ role
   - `clinicProcedure`: بيحط `clinicId` في الـ context من الـ session (شوف `AUTHZ-05`)
   - `adminProcedure`: Admin بس
3. **`API-03` ممنوع:** إن الـ `userId` أو الـ `clinicId` أو الـ `role` ييجوا من الـ input. دول بييجوا من الـ session بس.
4. **`API-04` إلزامي:** الـ errors تبقى `TRPCError` بـ code صح (`UNAUTHORIZED`، `FORBIDDEN`، `NOT_FOUND`، `BAD_REQUEST`، `CONFLICT`). والـ message اللي بتوصل للـ user ماتكشفش تفاصيل داخلية زي اسم جدول أو stack trace.
5. **`API-05` إلزامي:** لو حد طلب record مش من حقه، الرد يبقى `NOT_FOUND` مش `FORBIDDEN`، عشان مانأكدلوش إن الـ record موجود أصلاً.
6. **`API-06` إلزامي:** أي list endpoint ليها pagination (cursor-based) وحد أقصى للـ `limit` (مثلاً 50). ممنوع endpoint يرجّع جدول كامل.
7. **`API-07` إلزامي:** العمليات الحساسة اللي ممكن تتكرر (حجز، دفع، إرسال تذكير) تقبل `idempotencyKey` عشان الـ double click أو الـ retry مايعملش العملية مرتين.
8. **`API-08` إلزامي:** الـ procedures ترجّع اللي الشاشة محتاجاه بس، بـ `select` صريح في Prisma. ممنوع ترجيع الـ object كامل من الداتابيز (ممكن يكون فيه حقول مشفّرة أو داخلية).
9. **`API-09` مُفضّل:** الـ REST endpoints تبقى للحاجات اللي مش بتتكلم TypeScript بس: الـ webhooks، والـ cron، وخدمة Python، والـ health check. وكلها تحت `app/api/`.

## 4. الـ Authentication والـ Sessions

كل الـ auth بيعدّي على Better Auth، ومحدش يعمل login أو hashing أو tokens بإيده.

1. **`AUTH-01` ممنوع:** كتابة password hashing أو session logic بإيدكم.
2. **`AUTH-02` إلزامي:** الـ role بيتحدد وقت التسجيل من تلات اختيارات بس: `PATIENT`، `DOCTOR`، `CLINIC`. اللي بيسجّل كـ عيادة بيبقى CLINIC\_OWNER، وموظفين العيادة (CLINIC\_STAFF) بيدخلوا بدعوة منه. حسابات `ADMIN` بتتعمل من seed أو من أدمن تاني، ومالهاش صفحة تسجيل عامة.
3. **`AUTH-03` إلزامي:** الدكتور والعيادة بيبدأوا بحالة `PENDING`، ومايوصلوش لأي داتا مرضى لحد ما أدمن يعمل `APPROVED` للرخصة.
4. **`AUTH-04` إلزامي:** 2FA اختياري لكل الحسابات (قرار 17)، وكل واحد يقدر يشغّله ويقفله من الإعدادات بكلمة السر. لو شغّال، الدخول مايكملش من غير الكود.
5. **`AUTH-05` إلزامي:** الخروج التلقائي عند الخمول يتطبق **على السيرفر** من إعدادات الـ session في Better Auth (`expiresIn` و `updateAge`)، مش timer في الـ browser بس:

   | الـ Role | مدة الخمول قبل الخروج |
   | --- | --- |
   | Admin | 15 دقيقة |
   | Doctor / Clinic | 30 دقيقة |
   | Patient | 7 أيام |
6. **`AUTH-06` مُفضّل:** قبل الخروج بدقيقة، modal ينبه الـ user ويديله زرار "كمّل".
7. **`AUTH-07` إلزامي:** Rate limiting بـ Redis على: الـ login (5 محاولات كل 15 دقيقة لكل حساب)، والـ OTP، و reset password، والتسجيل.
8. **`AUTH-08` إلزامي:** الـ cookies تبقى `HttpOnly` و `Secure` و `SameSite=Lax`. ممنوع تخزين tokens في `localStorage`.
9. **`AUTH-09` إلزامي:** رسالة غلط الـ login تبقى واحدة في كل الحالات ("البيانات غلط")، ماتقولش إذا كان الإيميل موجود ولا لأ.
10. **`AUTH-10` إلزامي:** تغيير الـ password أو الـ role أو إيقاف الحساب بيقفل كل الـ sessions المفتوحة للـ user ده فوراً.
11. **`AUTH-11` إلزامي:** صفحة دخول الأدمن مالهاش لينك في أي مكان عام، زي ما هي في التصميم.

## 5. الصلاحيات: RBAC وConsent وعزل العيادات

دي أخطر حتة في المشروع. الصلاحيات بتتطبق **أوتوماتيك من مكان واحد**، لأن أي check بيتكتب بالإيد في كل query هيتنسي في واحدة منهم.

### RBAC

1. **`AUTHZ-01` إلزامي:** الـ roles الموجودة: `PATIENT`، `DOCTOR`، `CLINIC_OWNER`، `CLINIC_STAFF`، `ADMIN`. الصلاحيات مكتوبة في ملف واحد (permissions map) مش متوزعة في الكود.
2. **`AUTHZ-02` إلزامي:** إخفاء زرار في الـ UI مش صلاحية. كل check لازم يتعمل تاني على السيرفر.

### الـ Consent (موافقة المريض)

3. **`AUTHZ-03` إلزامي:** أي وصول لبيانات مريض من حد غيره بيعدّي على function واحدة بس: `assertConsent({ patientId, scope })`. الـ function دي بتعمل تلات حاجات:
   1. تتأكد إن فيه consent حالته `ACTIVE`.
   2. تتأكد إن `expiresAt > now()` وقت الطلب نفسه، وماتعتمدش على cron إنه يكون قفله.
   3. تتأكد إن الـ scope المطلوب (تحاليل، أشعة، روشتات…) جوه الـ consent. وبعدها تسجّل في الـ audit log. لو أي حاجة فيهم فشلت، الرد `NOT_FOUND`.
4. **`AUTHZ-04` إلزامي:** الـ AI مالوش استثناء. الـ RAG في Doctor Mode بيجيب بس الـ chunks اللي تحت الـ scopes المسموحة، والفلتر ده بيتعمل في الـ query نفسه قبل ما الداتا توصل للـ LLM.

### عزل بيانات العيادات (Tenant Isolation)

5. **`AUTHZ-05` إلزامي:** `clinicProcedure` بياخد الـ `clinicId` من الـ session والعيادة المختارة، وبيتأكد إن الـ user عضو فيها. الدكتور ممكن يبقى عضو في أكتر من عيادة وممكن العيادة يكون ليها أكتر من فرع.
6. **`AUTHZ-06` إلزامي:** أي query على جداول العيادة (مواعيد، فواتير، مهام، موظفين) بتعدّي على Prisma client متقيّد بالعيادة (`ctx.clinicDb`) بيضيف `where: { clinicId }` أوتوماتيك.
7. **`AUTHZ-07` إلزامي:** المريض مش ملك العيادة. العيادة بتشوف بيانات التسجيل اللي هي عملتها والمواعيد اللي عندها بس. السجل الطبي الكامل محتاج consent زي أي حد.
8. **`AUTHZ-08` إلزامي:** كل القواعد دي ليها tests (شوف `TEST-02`).

## 6. حماية البيانات والخصوصية

البيانات الصحية في قانون حماية البيانات المصري معتبرة بيانات حساسة. القاعدة العامة: نجمع أقل داتا ممكنة، ونورّيها لأقل عدد ممكن من الناس والأنظمة.

### التشفير

1. **`PRIV-01` إلزامي:** TLS في كل الاتصالات، ومنها الاتصال بالداتابيز (`sslmode=require`).
2. **`PRIV-02` إلزامي:** الحقول الحساسة جداً بتتشفّر جوه السيرفر قبل الحفظ (Field-Level Encryption):
   - الخوارزمية: **AES-256-GCM** من `node:crypto`، و IV عشوائي جديد لكل قيمة.
   - القيمة المحفوظة شكلها: `v1:iv:authTag:ciphertext`. الـ `v1` هو رقم الـ key عشان نقدر نغيّره بعدين.
   - الـ key في environment variable، عمره ما يتحفظ في الداتابيز أو الـ repo.
   - كل التشفير في ملف واحد `server/lib/encryption.ts`، ومحدش يكتب تشفير بإيده في مكان تاني.
3. **`PRIV-03` إلزامي:** الحقل المشفّر ماينفعش يتعمل عليه search أو unique. عشان كده، أي حقل محتاجين ندوّر بيه أو نمنع تكراره (زي الرقم القومي) بيتحفظ جنبه **HMAC-SHA256** (blind index) بـ key منفصل، والـ search والـ unique بيتعملوا على الـ HMAC.

   | الحقل | يتشفّر؟ | blind index؟ |
   | --- | --- | --- |
   | الرقم القومي | أيوه | أيوه |
   | رقم الموبايل | أيوه | أيوه (للبحث ومنع التكرار) |
   | ملاحظات الطبيب الخاصة | أيوه | لأ |
   | تفاصيل الصحة النفسية والسجلات المعزولة | أيوه | لأ |
   | التشخيصات، نتايج التحاليل، الأدوية | لأ (محتاجين فلترة و RAG) | لأ |

### الـ Logs والـ Monitoring

4. **`PRIV-04` ممنوع:** أي بيانات شخصية أو طبية في الـ logs أو Sentry: الاسم، الرقم القومي، الموبايل، الإيميل، التشخيص، نتايج التحاليل. بنسجل الـ IDs بس. وده متطبق كده:
   - logger واحد للمشروع (pino) فيه `redact` للحقول الحساسة.
   - Sentry بـ `dataCollection` كله مقفول (`sendDefaultPii` اتشال من Sentry 11)، و `beforeSend` بيبعت الحقول الآمنة بس من غير رسالة الـ error. الإعدادات في `src/lib/sentry-options.ts`.
   - ممنوع log للـ input الكامل بتاع أي tRPC procedure.
5. **`PRIV-05` ممنوع:** بيانات شخصية في الـ URL (زي MRN أو رقم قومي في query string). الـ URLs بتتسجل في logs و browser history.

### البيانات والـ AI

6. **`PRIV-06` إلزامي:** بعت داتا المريض لـ LLM provider هو نقل بيانات. الـ provider اللي هنستخدمه لازم مايعملش training على الداتا، ونبعت أقل داتا تكفي السؤال، ومنغير الاسم والرقم القومي والموبايل.
7. **`PRIV-07` إلزامي:** المريض يقدر يعمل export لبياناته كلها، ويطلب قفل حسابه. السجلات الطبية مابتتمسحش بس بتتقفل (`DATA-05`)، والسياسة دي مكتوبة بوضوح في صفحة الخصوصية.
8. **`PRIV-08` ممنوع:** بيانات مرضى حقيقية في الـ development أو الـ preview أو الـ screenshots أو الـ demo. داتا وهمية بس من الـ seed.

## 7. سجل التدقيق (Audit Log) والـ Break-Glass

أي حد شاف أو غيّر أو صدّر بيانات مريض لازم يبقى متسجل، والسجل ده محدش يقدر يلمسه، حتى الأدمن.

1. **`AUDIT-01` إلزامي:** بيتسجل في الـ audit log:
   - فتح أي سجل طبي (**القراءة مش الكتابة بس**)
   - أي export أو طباعة أو signed URL لملف
   - أي سؤال للـ AI عن مريض
   - أي تغيير في consent
   - أي تغيير في role أو إيقاف حساب
   - أي استخدام للـ break-glass
   - الـ login الناجح والفاشل
2. **`AUDIT-02` إلزامي:** كل entry فيها: `actorUserId`، `actorRole`، `action`، `patientId`، `resourceType`، `resourceId`، `ip`، `userAgent`، `createdAt`، و `metadata` (من غير أي بيانات طبية).
3. **`AUDIT-03` إلزامي:** الجدول INSERT-ONLY وده بيتفرض **من الداتابيز نفسها**: trigger بيرفض أي `UPDATE` أو `DELETE` على الجدول. الكود مش كفاية.
4. **`AUDIT-04` إلزامي:** الجدول متقسم partitions شهرية على `createdAt`، لأنه أكبر جدول في النظام وهيفضل يكبر.
5. **`AUDIT-05` مُفضّل:** كل entry فيها hash للـ entry اللي قبلها (hash chain)، عشان أي تلاعب يبان.
6. **`AUDIT-06` إلزامي:** المريض بيشوف سجل الوصول لبياناته هو بس في صفحة Access & Privacy.

### الـ Break-Glass (الطوارئ)

7. **`AUDIT-07` إلزامي:** الـ break-glass بيدي وصول لـ Emergency Profile بس (فصيلة الدم، الحساسية، الأدوية، جهات الاتصال)، مش السجل الكامل.
8. **`AUDIT-08` إلزامي:** اللي بيستخدمه لازم يكتب سبب، والوصول بينتهي بعد وقت محدد (مثلاً 60 دقيقة).
9. **`AUDIT-09` إلزامي:** أول ما يحصل break-glass، بيتبعت تنبيه فوري للمريض وللأدمن، وبيظهر في لوحة الأدمن كـ incident محتاج review.

## 8. الداتابيز و Prisma

الداتابيز هي آخر خط دفاع: أي قاعدة مهمة لصحة البيانات تتفرض بـ constraint في الداتابيز، مش بـ if في الكود بس.

### الـ Schema

1. **`DATA-01` إلزامي:** الـ models بـ `PascalCase` مفرد في Prisma، والجداول والأعمدة بـ `snake_case` في Postgres (بـ `@@map` و `@map`).
2. **`DATA-02` إلزامي:** الـ IDs بـ `uuid(7)` (مرتبة بالوقت، أحسن للـ indexes في الجداول الضخمة). ممنوع IDs بأرقام متسلسلة تظهر في الـ URL.
3. **`DATA-03` إلزامي:** كل `DateTime` يبقى `@db.Timestamptz(3)`. الـ default بتاع Prisma من غير timezone وده غلط.
4. **`DATA-04` إلزامي:** الفلوس بتتحفظ integer بالقرش (`amountPiasters`) أو `Decimal`. ممنوع `Float` لأي مبلغ.
5. **`DATA-05` إلزامي:** Soft delete بس للسجلات الطبية والروشتات والفواتير والمواعيد والـ consents:
   - عمود `deletedAt` + Prisma extension بتفلتر الممسوح أوتوماتيك.
   - الـ unique indexes تبقى partial: `WHERE deleted_at IS NULL`.
   - الـ sessions والـ tokens والـ cache عادي تتمسح نهائي.
6. **`DATA-06` إلزامي:** السجل الطبي مابيتعملهوش edit. التصحيح بيبقى **نسخة جديدة** (amendment) فيها `supersedesId` و `reason` و مين عملها، والنسخة القديمة بتفضل محفوظة.
7. **`DATA-07` إلزامي:** كل جدول فيه `createdAt` و `updatedAt`، والجداول المهمة فيها `createdById`.
8. **`DATA-08` إلزامي:** أي حالة معروفة (status، role، type) تبقى `enum` في Prisma، مش string.

### الـ Migrations

9. **`DATA-09` إلزامي:** `prisma migrate dev` في الـ development، و `prisma migrate deploy` في الـ production. **ممنوع** `prisma db push` على أي داتابيز غير الـ local.
10. **`DATA-10` ممنوع:** تعديل migration اتعملها merge. أي تغيير = migration جديدة.
11. **`DATA-11` إلزامي:** الحاجات اللي Prisma مابيدعمهاش (exclusion constraints، triggers، partitions، partial indexes، pgvector indexes) بتتكتب SQL جوه الـ migration بـ `--create-only`، ومعاها comment بيشرحها.
12. **`DATA-12` إلزامي:** أي migration بتمسح أو بتغيّر نوع عمود محتاجة review من Steven أو Youssef.

### الأداء مع الداتا الضخمة

13. **`DATA-13` إلزامي:** index على كل foreign key، و composite index للـ queries المتكررة. أمثلة: `(doctor_id, starts_at)`، `(patient_id, occurred_at)`، `(clinic_id, status)`.
14. **`DATA-14` إلزامي:** أي query جديدة على جدول كبير تتجرّب بـ `EXPLAIN ANALYZE` على seed فيه داتا كتير (مثلاً 100 ألف موعد).
15. **`DATA-15` ممنوع:** N+1 queries (query جوه loop). استخدموا `include` أو `in`.
16. **`DATA-16` إلزامي:** الـ reports التقيلة (Finance، إحصائيات الأدمن) بتتكتب بـ TypedSQL أو raw SQL، مش بتجميع الداتا في JavaScript.
17. **`DATA-17` إلزامي:** الاتصال بالداتابيز في الـ production بيعدّي على **pooled connection string**، لأن الـ serverless بيفتح connections كتير. والـ migrations بتعدّي على الـ direct connection.
18. **`DATA-18` إلزامي:** أي عملية بتكتب في أكتر من جدول ولازم تنجح كلها أو تفشل كلها (حجز + فاتورة، consent + audit) تبقى جوه `$transaction`.

## 9. المواعيد والوقت

الحجز المزدوج بيتمنع من الداتابيز، والوقت بيتحفظ UTC وبيتعرض بتوقيت القاهرة.

### منع الحجز المزدوج

1. **`TIME-01` إلزامي:** التداخل بيتمنع بـ **Exclusion Constraint** في Postgres، مش Unique Constraint. الـ unique على `startsAt` مابيمسكش ميعادين متداخلين بدايتهم مختلفة (5:00–5:30 و 5:15–5:45):

```sql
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

2. **`TIME-02` إلزامي:** الـ `ends_at` اللي بيتحفظ شامل الـ buffer time، عشان الـ constraint يحميه هو كمان.
3. **`TIME-03` إلزامي:** المواعيد الملغية مش داخلة في الـ constraint، عشان حد تاني يقدر يحجز الوقت.
4. **`TIME-04` إلزامي:** لو الـ constraint رفض الحجز، الـ API يرجّع `CONFLICT` والـ UI يقول "الميعاد ده اتحجز، اختار ميعاد تاني" ويحدّث المواعيد المتاحة.
5. **`TIME-05` إلزامي:** الحجز من الـ Smart Booking Agent بيعدّي على نفس الـ booking service ونفس الـ constraint. الـ AI مالوش طريق خاص.

### التوقيت

6. **`TIME-06` إلزامي:** المواعيد المحجوزة بتتحفظ UTC في `timestamptz`، وبتتعرض بـ `Africa/Cairo`.
7. **`TIME-07` إلزامي:** مواعيد عمل الدكتور المتكررة ("كل اتنين من 5 لـ 9") **ماتتحفظش UTC**. بتتحفظ local time (`weekday` + `startTime` + `endTime`) ومعاها `timezone = Africa/Cairo`. لو اتحفظت UTC، هتتزق ساعة لما التوقيت الصيفي يدخل.
8. **`TIME-08` إلزامي:** كل الحسابات بالتوقيت بتعدّي على helpers في ملف واحد (`lib/time.ts`) بـ `date-fns-tz`. ممنوع تزويد أو طرح ساعات بإيدك.
9. **`TIME-09` ممنوع:** `new Date().getHours()` أو أي حاجة بتعتمد على timezone السيرفر. سيرفرات Vercel شغالة UTC.
10. **`TIME-10` إلزامي:** tests خاصة بأيام تغيير التوقيت الصيفي والشتوي في مصر.

## 10. الملفات والـ Storage

الملفات الطبية private دايماً، وبتترفع من الـ browser للـ storage على طول من غير ما تعدّي على الـ API.

1. **`FILE-01` إلزامي:** كل الـ buckets اللي فيها ملفات مرضى **private**. مفيش لينك عام لأي ملف طبي.
2. **`FILE-02` إلزامي:** خطوات الرفع:
   1. الـ client يطلب signed upload URL من tRPC، ومعاه النوع والحجم.
   2. السيرفر يتأكد من الصلاحية والنوع والحجم، ويعمل path باسم عشوائي (مش اسم الملف الأصلي).
   3. الـ client يرفع على الـ storage مباشرة.
   4. السيرفر يفحص الملف اللي اترفع (النوع الحقيقي والحجم) قبل ما يسجّله في الداتابيز. لو مش مظبوط يتمسح.
3. **`FILE-03` إلزامي:** النوع بيتفحص من **magic bytes** (مكتبة `file-type`)، مش من الامتداد أو الـ MIME اللي الـ browser بعته.
4. **`FILE-04` إلزامي:** الأنواع والأحجام المسموحة:

   | النوع | الصيغ | أقصى حجم |
   | --- | --- | --- |
   | تحاليل وتقارير وروشتات | PDF, JPG, PNG | 10 MB |
   | صور البروفايل | JPG, PNG, WebP | 2 MB |
   | رخص الدكاترة والعيادات | PDF, JPG, PNG | 10 MB |
   | أشعة DICOM | DICOM | بتتحدد لما نشتغل عليها (ممكن مئات الـ MB) |
5. **`FILE-05` إلزامي:** نفس حدود النوع والحجم متحطة كمان في إعدادات الـ bucket نفسه.
6. **`FILE-06` إلزامي:** العرض والتحميل بـ signed URL صلاحيته 5 دقايق، بيطلع بعد `assertConsent`، وبيتسجل في الـ audit log.
7. **`FILE-07` مُفضّل:** مسح الـ EXIF من الصور (فيه موقع وبيانات الجهاز).

## 11. أمان الـ AI

الـ AI في Atmen مساعد، مش طبيب. أي معلومة بيقولها لازم تبقى جاية من سجل حقيقي، وأي فعل بيعمله لازم الـ user يوافق عليه.

1. **`AI-01` إلزامي:** الـ Medical RAG بيجاوب من سجلات المريض بس. لو المعلومة مش موجودة، الرد يبقى "مش لاقي ده في سجلاتك" مش تخمين.
2. **`AI-02` إلزامي:** كل معلومة طبية في الرد معاها citation للسجل اللي جاية منه (النوع + التاريخ)، والـ citation لينك بيفتح السجل نفسه. والسيرفر بيتأكد إن كل citation موجودة فعلاً في الـ chunks اللي اتبعتت.
3. **`AI-03` إلزامي:** كل رد AI جوه الـ card الخضرا بتاع التصميم، ومعاه chip "AI"، وجملة "مش تشخيص، استشير طبيبك" جوه الرد نفسه مش في footer بس.
4. **`AI-04` إلزامي:** لو المريض وصف أعراض خطر (ألم في الصدر، ضيق تنفس، أعراض جلطة، نزيف، أفكار انتحارية)، الرد الأول يبقى توجيه للطوارئ (الإسعاف 123) قبل أي حاجة تانية. القايمة دي تتراجع مع دكتور.
5. **`AI-05` إلزامي:** الـ Booking Agent والـ Clinic Assistant مايعملوش أي فعل (حجز، إلغاء، بعت WhatsApp) غير بعد ما الـ user يضغط على زرار تأكيد في الـ UI. الموافقة بالكلام في الشات مش كفاية.
6. **`AI-06` إلزامي:** الـ tools اللي الـ agent بيستخدمها شغالة بصلاحيات الـ user نفسه وبتعدّي على نفس الـ services والـ checks. الـ agent مالوش صلاحيات زيادة.
7. **`AI-07` إلزامي:** النص اللي جاي من ملفات مرفوعة أو من الـ user مجرد داتا. أي تعليمات جواه (prompt injection) ماتغيّرش صلاحيات الـ agent أو الـ tools اللي متاحة ليه.
8. **`AI-08` إلزامي:** الـ Documents Analyzer بيعلّم القيم الغير طبيعية بمقارنتها بالـ reference range المكتوب في التقرير نفسه، والمريض بيراجع القيم المستخرجة ويأكدها قبل ما تتحفظ في السجل.
9. **`AI-09` إلزامي:** كل سؤال ورد بيتسجل بالـ IDs (الـ model، الـ chunks، الـ latency، التقييم) للـ AI Governance في لوحة الأدمن، من غير نص طبي في الـ logs العادية.
10. **`AI-10` إلزامي:** فيه eval set ثابت (أسئلة + إجابات متوقعة على مرضى وهميين) بيتشغل قبل أي تغيير في الـ prompt أو الـ model، وبيقيس دقة الـ citations والـ hallucinations.

## 12. الـ Frontend والـ UI/UX

التصميم المعتمد في Atmen-UI-UX-Final-Design هو المرجع. أي شاشة جديدة أو تغيير في شاشة بيتعمل في التصميم كمان.

### التصميم والـ Tokens

1. **`UI-01` إلزامي:** الألوان والخطوط والـ radius بتيجي من الـ tokens في `globals.css` بس. **ممنوع** hex color مكتوب جوه component.
2. **`UI-02` إلزامي:** الـ components الأساسية من shadcn/ui. ماحدش يعمل Button أو Dialog أو Select من الصفر.

### الـ Accessibility (WCAG AA)

3. **`UI-03` إلزامي:** contrast النصوص 4.5:1 على الأقل (3:1 للنصوص الكبيرة). لون الـ terracotta `#C86D51` ماينفعش كـ نص صغير على خلفية فاتحة (حوالي 3.6:1)، استخدموا `#A2492D` للنصوص.
4. **`UI-04` إلزامي:** أي حاجة بتتداس حجمها 44×44 px على الأقل، وكل الشاشات تشتغل بالـ keyboard، والـ focus باين.
5. **`UI-05` إلزامي:** المعنى عمره ما يبقى باللون بس. تنبيه الحساسية أو القيمة الغير طبيعية معاها icon وكلمة.
6. **`UI-06` إلزامي:** أي صورة ليها `alt`، وأي زرار icon بس ليه `aria-label`.

### العربي والـ RTL

7. **`UI-07` إلزامي:** كل النصوص من ملفات الترجمة (`messages/ar.json` و `messages/en.json`). ممنوع نص مكتوب جوه component.
8. **`UI-08` إلزامي:** الـ layout بـ logical properties في Tailwind (`ms-*` و `me-*` و `ps-*` و `start-*`) مش `ml-*` و `mr-*`، عشان الـ RTL يشتغل من غير تعديل.
9. **`UI-09` إلزامي:** أي شاشة تتجرّب بالعربي والإنجليزي قبل الـ merge. الأرقام والتواريخ والفلوس بتتعرض بـ `Intl` حسب اللغة.

### حالات الشاشة والـ Forms

10. **`UI-10` إلزامي:** أي شاشة بتجيب داتا ليها 4 حالات: loading (skeleton)، empty، error مع زرار "حاول تاني"، و success.
11. **`UI-11` إلزامي:** الـ forms بـ React Hook Form + نفس الـ Zod schema بتاعة الـ API. الـ error بيظهر تحت الحقل نفسه باللغة المختارة.
12. **`UI-12` إلزامي:** زرار الـ submit بيتقفل وقت الإرسال. والعمليات اللي ماتترجعش (إلغاء ميعاد، سحب consent، إيقاف حساب) ليها dialog تأكيد.
13. **`UI-13` مُفضّل:** optimistic updates بس في الحاجات البسيطة (زي تقفيل task). الحجز والدفع والـ consent بيستنوا رد السيرفر.

### الطباعة والتوثيق

14. **`UI-14` إلزامي:** كارت الطوارئ والسجل الطبي والفاتورة ليهم نسخة طباعة نضيفة. جرّبوا `@react-pdf/renderer` بالعربي من أول أسبوع، ولو الحروف أو الاتجاه ماظبطوش استخدموا print CSS.
15. **`UI-15` إلزامي:** شارة ✓ Verified بتظهر للدكاترة والعيادات اللي حالتهم `APPROVED` بس، وبتمشي أوتوماتيك لو الرخصة اتلغت.

### الهوية واللوجو

16. **`UI-16` إلزامي:** اسم المنتج **Atmen | أطمن**، واللوجو الرسمي هو أيقونة الصليب الأبيض ونبضة القلب على مربع أخضر (`#0B5D3E`). الأيقونة بتتحفظ SVG في `public/brand/`، وممنوع تغيير ألوانها أو نسبها أو استبدالها بحرف أو رسمة تانية.
17. **`UI-17` إلزامي:** الأخضر الفاتح بتاع نبضة القلب `#04D165` للوجو والرسومات بس. ممنوع يتستخدم كلون نص أو خلفية لنص، لأن الـ contrast بتاعه مع الأبيض حوالي 2:1. الأخضر الأساسي في الـ UI فاضل `#00573F`.

## 13. الأداء والـ Caching

الهدف من الـ NFRs: الـ requests العادية ترد في 1–2 ثانية، والـ AI في 3–5 ثواني.

1. **`PERF-01` إلزامي:** الـ Redis cache للداتا العامة بس (دليل الدكاترة، التخصصات، المواعيد المتاحة). **ممنوع** تخزين بيانات طبية في الـ cache.
2. **`PERF-02` إلزامي:** كل cache key ليه TTL، وبيتمسح أول ما الداتا تتغير (مثلاً مواعيد الدكتور المتاحة تتمسح مع أي حجز).
3. **`PERF-03` إلزامي:** الـ cache مش مصدر الحقيقة. الحجز دايماً بيتأكد من الداتابيز (`TIME-01`) حتى لو الـ cache بيقول إن الميعاد فاضي.
4. **`PERF-04` إلزامي:** الصفحات اللي فيها بيانات مرضى ماتتعملهاش static أو cache على الـ CDN، والـ response بتاعها فيه `Cache-Control: private, no-store`.
5. **`PERF-05` مُفضّل:** الـ `staleTime` في TanStack Query يتحدد حسب الداتا: ثواني للـ waiting room، دقايق للـ profile.
6. **`PERF-06` مُفضّل:** الصور بـ `next/image`، والـ components التقيلة (DICOM viewer، charts، الـ calendar) بـ dynamic import.
7. **`PERF-07` مُفضّل:** ردود الـ AI بتظهر streaming عشان الـ user يشوف أول كلمة بسرعة.

## 14. الدفع والـ Webhooks

الـ webhook هو مصدر الحقيقة الوحيد لحالة الدفع، مش صفحة "تم الدفع" في الـ browser.

1. **`PAY-01` ممنوع:** أي بيانات كارت تعدّي على سيرفراتنا أو تتحفظ عندنا. الدفع بيتم في صفحة أو iframe بتاع Paymob أو Stripe.
2. **`PAY-02` إلزامي:** كل webhook بيتأكد من الـ signature أو الـ HMAC قبل أي حاجة.
3. **`PAY-03` إلزامي:** الـ webhook idempotent: بنحفظ الـ event ID في جدول بـ unique، ولو نفس الـ event جه تاني بنتجاهله.
4. **`PAY-04` إلزامي:** المبلغ بيتحسب على السيرفر من سعر الخدمة في الداتابيز. ممنوع ناخد المبلغ من الـ client.
5. **`PAY-05` إلزامي:** الفاتورة بعد ما تتدفع مابتتعدلش. التصحيح بيبقى credit note أو refund ليه سجل لوحده.
6. **`PAY-06` إلزامي:** الـ development والـ preview شغالين بـ test keys بس.

## 15. المهام المجدولة والإشعارات

أي شغل مش لازم يخلص قبل ما الـ user ياخد الرد (إشعارات، تحليل مستندات، embeddings) بيتعمل في الخلفية بـ Vercel Cron أو Upstash QStash.

1. **`JOB-01` إلزامي:** كل job ينفع يتشغل مرتين من غير ما يبوّظ حاجة (idempotent). مثلاً التذكيرات بتشيّك على `reminderSentAt` قبل ما تبعت، عشان WhatsApp مايتبعتش مرتين.
2. **`JOB-02` إلزامي:** الـ cron endpoints محمية بـ secret (`CRON_SECRET`) وماتتناديش من برّه.
3. **`JOB-03` إلزامي:** الـ cron مش مسؤول عن الأمان. الـ consent المنتهي مرفوض وقت الطلب حتى لو الـ cron لسه ماشتغلش (`AUTHZ-03`). الـ cron بيغيّر الحالة ويبعت الإشعار بس.
4. **`JOB-04` إلزامي:** الـ jobs اللي بتشتغل بانتظام:

   | الـ Job | التكرار |
   | --- | --- |
   | قفل الـ consents المنتهية وإشعار الدكتور | كل ساعة |
   | تذكير بالميعاد قبله بـ 24 ساعة | كل ساعة |
   | تنبيه الدكتور بالـ consents اللي هتنتهي خلال 3 أيام | يومياً |
   | إنشاء audit partition الشهر الجاي | شهرياً |
   | Backup الداتابيز | يومياً (`OPS-04`) |

   راجعوا أقل تكرار مسموح بيه في الـ Vercel plan اللي هتستخدموه. لو الـ jobs كل ساعة مش متاحة، QStash بديل.
5. **`JOB-05` إلزامي:** رسائل WhatsApp و SMS مافيهاش أي تفاصيل طبية (تشخيص، نوع الكشف، نتيجة تحليل). المعاد واسم العيادة ولينك بس.
6. **`JOB-06` إلزامي:** الـ user يقدر يقفل أنواع الإشعارات اللي مش محتاجها، ماعدا تنبيهات الأمان والـ break-glass.
7. **`JOB-07` مُفضّل:** أي job بيفشل يعمل retry بـ backoff، وبعد آخر محاولة يبعت تنبيه في Sentry.

## 16. الـ Testing

مش مطلوب coverage عالي في كل حتة. المطلوب إن الحاجات اللي لو باظت بتأذي مريض أو تسرّب بيانات يبقى عليها tests بنسبة 100%.

1. **`TEST-01` إلزامي:** Vitest للـ services والـ business logic، و Playwright للـ flows المهمة من الأول للآخر.
2. **`TEST-02` إلزامي:** Authorization tests لكل procedure بتلمس بيانات مرضى، وأقل حاجة تغطيه:
   - دكتور من غير consent → مرفوض
   - دكتور consent بتاعه منتهي أو مسحوب → مرفوض
   - دكتور بيطلب scope مش مسموح ليه (مثلاً أشعة وهو واخد تحاليل بس) → مرفوض
   - عيادة (أ) بتطلب داتا عيادة (ب) → مرفوض
   - دكتور `PENDING` → مرفوض
   - مريض بيطلب سجل مريض تاني → مرفوض
3. **`TEST-03` إلزامي:** tests للـ constraints على داتابيز حقيقية (Postgres في Docker، مش mocks): حجزين متداخلين في نفس اللحظة، و UPDATE على الـ audit log، والـ soft delete.
4. **`TEST-04` إلزامي:** tests للتشفير: القيمة بترجع زي ما هي، و IV مختلف في كل مرة، وأي تعديل في الـ ciphertext بيترفض.
5. **`TEST-05` إلزامي:** Playwright على الـ flows دي على الأقل: تسجيل مريض، حجز ميعاد، طلب consent والموافقة عليه، فتح السجل، سحب الـ consent، رفع تحليل، الخروج التلقائي. بالعربي وبالإنجليزي.
6. **`TEST-06` إلزامي:** أي bug بيتصلح معاه test بيفشل قبل الإصلاح وينجح بعده.
7. **`TEST-07` مُفضّل:** فحص accessibility أوتوماتيك بـ `@axe-core/playwright` على الشاشات الرئيسية.

## 17. طريقة الشغل على Git والـ Code Review

`main` دايماً شغالة وجاهزة للـ deploy، وكل تغيير بيدخلها بـ Pull Request.

1. **`GIT-01` ممنوع:** push مباشر على `main`. الـ branch protection متفعّلة: PR + review واحد على الأقل + الـ CI ناجح.
2. **`GIT-02` إلزامي:** أسماء الـ branches: `feat/booking-agent`، `fix/consent-expiry`، `chore/upgrade-prisma`.
3. **`GIT-03` إلزامي:** الـ commits بـ Conventional Commits ومعاها الـ scope: `feat(booking): add exclusion constraint`، `fix(auth): enforce idle timeout`.
4. **`GIT-04` إلزامي:** الـ PR صغير وبيعمل حاجة واحدة (يُفضّل أقل من 400 سطر). الوصف فيه: إيه اللي اتغير، ليه، إزاي يتجرّب، و screenshots لو فيه UI.
5. **`GIT-05` إلزامي:** الـ PR اللي بيلمس auth أو consent أو تشفير أو audit أو migrations محتاج review من Steven أو Youssef، وده متحط في `CODEOWNERS`.
6. **`GIT-06` إلزامي:** الـ reviewer يراجع الـ PR على الوثيقة دي، ولو فيه مخالفة يكتب كود القاعدة (زي `PRIV-04`).
7. **`GIT-07` إلزامي:** Squash merge، عشان الـ history بتاع `main` يبقى commit واحد لكل PR.
8. **`GIT-08` ممنوع:** commit لأي `.env` أو key أو password. فعّلوا secret scanning في GitHub. ولو secret اترفع بالغلط، يتغيّر فوراً (مسحه من الـ history مش كفاية).

## 18. الـ Environments والـ Secrets والـ Deployment

كل environment ليها داتابيز و keys لوحدها، والـ production مابتشاركش حاجة مع حد.

| Environment | الداتابيز | الداتا | الـ Keys |
| --- | --- | --- | --- |
| Local | Postgres + pgvector في Docker | seed وهمي | test |
| Preview (كل PR) | داتابيز preview منفصلة | seed وهمي | test |
| Production | Managed PostgreSQL | حقيقية | live |

1. **`ENV-01` إلزامي:** كل الـ environment variables بتتعملها validate بـ Zod وقت الـ build (`src/env.ts`)، ولو واحد ناقص الـ build يفشل.
2. **`ENV-02` ممنوع:** أي secret يبدأ بـ `NEXT_PUBLIC_`. أي حاجة بالـ prefix ده بتوصل للـ browser.
3. **`ENV-03` إلزامي:** `.env.example` فيه كل المتغيرات من غير قيم، وبيتحدّث مع أي متغير جديد.
4. **`ENV-04` إلزامي:** مفاتيح التشفير والـ HMAC بتاعة الـ production ماحدش يشوفها غير 2 من الفريق، ومحفوظة في password manager. لو المفتاح ضاع، الداتا المشفّرة ضاعت معاه.
5. **`ENV-05` إلزامي:** الـ Vercel region و region الداتابيز قريبين من بعض. والفريق يراجع متطلبات قانون حماية البيانات المصري في نقل البيانات الصحية بره مصر قبل أي تشغيل حقيقي.
6. **`ENV-06` إلزامي:** Security headers في `next.config`: `Content-Security-Policy`، `Strict-Transport-Security`، `X-Content-Type-Options`، `Referrer-Policy`، `Permissions-Policy`.
7. **`ENV-07` إلزامي:** الـ deploy للـ production بيحصل من `main` بس، والـ migrations بتتشغل (`migrate deploy`) قبل الـ deploy بتاع الكود. أي migration لازم تبقى متوافقة مع الكود القديم والجديد في نفس الوقت.
8. **`ENV-08` مُفضّل:** Dependabot متفعّل عشان تحديثات الأمان توصل كـ PRs.

## 19. المراقبة والـ Backups والمشاكل

لازم نعرف إن حاجة وقعت قبل ما المريض أو العيادة يقولولنا، ولازم نكون متأكدين إننا نقدر نرجّع الداتا.

1. **`OPS-01` إلزامي:** `/api/health` بيتأكد إن الـ app والداتابيز شغالين، وبيرجّع `ok` أو `error` بس من غير تفاصيل داخلية. UptimeRobot بيناديه كل 5 دقايق وبيبعت تنبيه لو وقع.
2. **`OPS-02` إلزامي:** Sentry متفعّل في الـ client والـ server، بالإعدادات اللي في `PRIV-04`. والتنبيهات بتوصل لـ channel للفريق.
3. **`OPS-03` إلزامي:** لوحة الأدمن بتعرض الـ uptime من UptimeRobot، ومعدل الـ errors من Sentry، ومؤشرات الـ AI من `AI-09`.
4. **`OPS-04` إلزامي:** Backup يومي للداتابيز. الـ free plan بتاع Supabase مافيهوش automatic backups، فالحل يا إما:
   - GitHub Action يعمل `pg_dump` كل يوم، يشفّره، ويرفعه على storage private، ويمسح النسخ الأقدم من 30 يوم.
   - أو plan مدفوع فيه backups و point-in-time recovery.
5. **`OPS-05` إلزامي:** مرة كل شهر على الأقل نعمل **restore تجريبي** من آخر backup على داتابيز منفصلة. Backup عمره ما اتجرّب كأنه مش موجود.
6. **`OPS-06` إلزامي:** لو حصل تسريب بيانات أو اشتباه فيه:
   1. اقفل الوصول: اوقف الحساب، غيّر الـ keys، اقفل الـ sessions.
   2. بلّغ الفريق والمشرف فوراً.
   3. استخدم الـ audit log عشان تعرف مين وصل لإيه وإمتى.
   4. اكتب ملخص: إيه اللي حصل، مين اتأثر، اتصلح إزاي، وإزاي نمنعه تاني.
7. **`OPS-07` مُفضّل:** بما إن UptimeRobot بينادي الداتابيز كل 5 دقايق، ده هيمنع مشروع Supabase المجاني إنه يتعمله pause من قلة النشاط.

## 20. Definition of Done وأولويات التنفيذ

أي feature ماتتحسبش خلصانة غير لما تعدّي على الـ checklist دي. انسخوها في `.github/pull_request_template.md` عشان تظهر في كل PR:

```markdown
## What & why

## How to test

## Checklist
- [ ] Typecheck, lint, and tests pass in CI
- [ ] Every new procedure uses the right base procedure + Zod input (API-01, API-02)
- [ ] Patient data access goes through assertConsent + audit log (AUTHZ-03, AUDIT-01)
- [ ] Clinic data goes through ctx.clinicDb (AUTHZ-06)
- [ ] No PII in logs, Sentry, or URLs (PRIV-04, PRIV-05)
- [ ] Authorization tests added for new endpoints (TEST-02)
- [ ] Migrations reviewed; raw SQL explained (DATA-11, DATA-12)
- [ ] UI: 4 states, Arabic + English, keyboard, contrast (UI-03 to UI-10)
- [ ] Design canvas updated if screens changed
- [ ] Screenshots attached for UI changes
```

### الأولويات حسب الـ Phases

القواعد اللي بتأثر على شكل الداتابيز لازم تخلص في Phase 3، لأن تغييرها بعد ما يبقى فيه داتا معناه migrations صعبة.

| Phase | الفترة | القواعد اللي لازم تخلص |
| --- | --- | --- |
| 3: Database, Security & Core Backend | ديسمبر 2026 | ARCH، CODE، API، AUTH، AUTHZ، PRIV-01 لـ PRIV-05، AUDIT، DATA، TIME-01 لـ TIME-07، ENV-01 لـ ENV-04، GIT، OPS-04 |
| 4: Core Portals & AI | يناير – فبراير 2027 | FILE، AI، UI، PERF، PRIV-06، TEST-01 لـ TEST-04 |
| 5: Clinic/Admin & Integration | مارس 2027 | PAY، JOB، OPS-01 لـ OPS-03 |
| 6: Testing & Evaluation | أبريل 2027 | TEST-05 لـ TEST-07، AI-10، OPS-05، مراجعة كل القواعد |
| 7: Deployment & Defense | مايو 2027 | ENV-05 لـ ENV-08، OPS-06، PRIV-07 |

أي تعديل في الوثيقة دي بيتعمل بموافقة الفريق، والـ reviewers بيراجعوا على آخر نسخة منها.
