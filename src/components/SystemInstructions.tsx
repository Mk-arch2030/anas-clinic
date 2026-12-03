import React from 'react';

// Static system instructions and clarifications for the connected clinic, in one place.
// Every statement here mirrors a rule already enforced by the server, the schema, or the
// connected panels - this component teaches, it does not define behavior.
type Language = 'ar' | 'en';

function Section({ title, items }: { title: string; items: string[] }) {
  return (
    <section className="theme-panel rounded-xl p-4 mb-4">
      <h3 className="font-bold mb-2">{title}</h3>
      <ul className="list-disc ps-5 space-y-1 text-sm">{items.map((item, i) => <li key={i}>{item}</li>)}</ul>
    </section>
  );
}

export function SystemInstructions({ language, capabilitiesNotice }: { language: Language; capabilitiesNotice?: React.ReactNode }) {
  const ar = language === 'ar';
  return (
    <div dir={ar ? 'rtl' : 'ltr'}>
      {capabilitiesNotice && <div className="theme-surface border theme-border rounded-xl p-6 mb-4">{capabilitiesNotice}</div>}

      <Section
        title={ar ? 'يوم العيادة والزيارات' : 'Clinic Day and Visits'}
        items={ar ? [
          'يوم العيادة يفتحه ويقفله الطبيب فقط.',
          'قفل اليوم ممنوع طالما فيه زيارة لم تنتهِ.',
          'خروج المريض لازم يتم قبل قفل اليوم، والزيارة المفتوحة لازم يتحفظ كشفها قبل الخروج، أو تتلغى.',
          'إلغاء الزيارة بأمر الطبيب فقط وبسبب مكتوب، ولو لا يوجد كشف محفوظ، وتسجيل الإلغاءات يراه الطبيب فقط. الزيارة البديلة تبدأ بوصول جديد.',
          'حالة المريض يكملها الطبيب فقط، ومن ملف المريض.',
        ] : [
          'The Clinic Day is opened and closed by the Doctor only.',
          'Day close is blocked while any visit is not ended.',
          'Patient exit must happen before day close, and an open visit needs its consultation saved before exit, or a cancellation.',
          'Visit cancellation is Doctor-only, with a written reason, only when no consultation is saved, and the cancellation log is visible to the Doctor only. A replacement visit starts with a new arrival.',
          'Only the Doctor completes a case, from the patient file.',
        ]}
      />

      <Section
        title={ar ? 'الروشتة' : 'The Prescription'}
        items={ar ? [
          'المسودة مؤقتًا تكفيها اسم الدواء؛ الاعتماد يحتاج اسم الدواء والجرعة والتكرار والمدة لكل دواء.',
          'الاعتماد للطبيب فقط، ويحفظ نسخة من بيانات المريض وقت الاعتماد. الطباعة ليست اعتمادًا.',
          'تصحيح روشتة معتمدة ينتج إصدارًا جديدًا غير معتمد، والأصل المعتمد يظل محفوظًا كما هو.',
          'مهلة التصحيح ٧٢ ساعة كاملة من قفل الطبيب لليوم، وبعدها بإجراء استثنائي بسبب وضرورة وجملة تأكيد.',
          'زيارات الأيام المقفولة يصلها الطبيب من قائمة في ملف المريض.',
        ] : [
          'Provisionally, a draft needs only a medication name; authorization needs medication, dose, frequency and duration for every item.',
          'Authorization is Doctor-only and stores a snapshot of the patient data at authorization time. Printing is not authorization.',
          'Correcting an authorized prescription makes a new unauthorized version; the authorized original stays as it is.',
          'The correction period is 72 full hours from the Doctor closing the day, then an exceptional procedure with reason, necessity and a typed sentence.',
          'The Doctor reaches closed-day visits from a list in the patient file.',
        ]}
      />

      <Section
        title={ar ? 'تعديل البيانات الشخصية للمريض' : 'Editing patient personal data'}
        items={ar ? [
          'القابل للتعديل: الاسم والمهنة والتليفون والنوع وتاريخ الميلاد فقط. رقم CPN وتاريخ التسجيل ثابتان.',
          'التعديل للطبيب، أو للممرض بتفويض صريح من الطبيب في يوم مفتوح وبدون كشف جارٍ، وبسبب مكتوب وتأكيد، مع سجل بالقيم القديمة والجديدة يراه الطبيب.',
          'المستندات الصادرة تحتفظ بالبيانات كما كانت وقت الإصدار.',
        ] : [
          'Editable: name, profession, phone, sex and date of birth only. The CPN and the registration date are fixed.',
          'Edits are made by the Doctor, or by the Nurse with an explicit Doctor grant on an open day and not during a consultation, with a written reason and confirmation, and a kept old/new history the Doctor can see.',
          'Issued documents keep the data as at issue.',
        ]}
      />

      <Section
        title={ar ? 'الحسابات والدخول' : 'Accounts and sign-in'}
        items={ar ? [
          'الدخول من البوابة الخارجية بملصق دخول وكلمة سر لكل دور (طبيب / ممرض).',
          'كلمة السر لا تُخزَّن ولا تُسترجع: المحفوظ هو بصمة تحقق مشفّرة فقط. لو اتنسيت، الحل الوحيد هو عمل كلمة جديدة.',
          'الممرض لا يقدر إلا على ما يفعّله له الطبيب من صلاحيات (اللوحة الخاصة بها في هذا التبويب).',
        ] : [
          'Sign-in happens through the external gate with a login label and password per role (Doctor / Nurse).',
          'Passwords are never stored or recoverable: only an encrypted verifier is kept. If one is forgotten, the only fix is setting a new one.',
          'A Nurse can do only what the Doctor turns on (the permissions panel in this tab).',
        ]}
      />

      <Section
        title={ar ? 'التخزين والتنبيهات' : 'Storage and notices'}
        items={ar ? [
          'هذه النسخة متصلة بالخادم: السجلات محفوظة في قاعدة PostgreSQL على هذا الجهاز بهوية موحدة. نسخة الاستوديو ديمو مستقلة وتحفظ في المتصفح فقط، وبياناتها لا علاقة لها بهذه البيانات.',
          'تنبيه مهم: لا توجد نسخة احتياطية مضبوطة بعد. البيانات حاليًا على هذا الجهاز فقط.',
          'تنبيه مسودات تصحيح الروشتة المنتهية مهلة ٧٢ ساعة يظهر للطبيب أعلى كل التبويبات؛ وهو معلومة فقط ولا يعتمد ولا يلغي شيئًا.',
          'مفتاح الطوارئ VIP_LOCKDOWN=1 يوقف الدخول الجديد وكل كتابة ويبقي القراءة، وهو مطفأ افتراضيًا.',
        ] : [
          'This copy is connected: records live in a PostgreSQL database on this device under one identity. The Studio copy is a separate demo kept in browser storage, and its data has nothing to do with this data.',
          'Important notice: no backup is set up yet. The data currently lives on this device only.',
          'The reminder of prescription correction drafts past the 72-hour period shows for the Doctor above every tab; it is information only and authorizes or cancels nothing.',
          'The emergency switch VIP_LOCKDOWN=1 stops new sign-ins and every write while reads keep working; it is off by default.',
        ]}
      />
    </div>
  );
}
