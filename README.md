<p align="center"><img src="icons/icon128.png" width="96" alt="AI Chat RTL icon"></p>

<h1 align="center">AI Chat RTL Text Direction</h1>

<p align="center"><a href="#العربية">العربية</a> · <a href="#english">English</a></p>

<div dir="rtl">

## العربية

إضافة لمتصفح Chrome تصحّح اتجاه النص العربي، والنص المختلط بالإنجليزية، في مواقع محادثات الذكاء الاصطناعي.

### ما الذي تفعله؟

- تعرض الفقرات العربية من اليمين إلى اليسار، وتترك الإنجليزية من اليسار إلى اليمين.
- تصحّح العناوين والقوائم والجداول، بما في ذلك ترتيب أعمدة الجداول العربية.
- تعمل أثناء كتابة الرد، دون انتظار اكتماله.
- لا تغيّر اتجاه كتل الأكواد، ولا تمسّ مربع الكتابة.

### المواقع المدعومة

- Claude
- ChatGPT
- Gemini
- Google AI Studio
- وضع الذكاء الاصطناعي في بحث Google ‏(AI Mode)
- NotebookLM / Gemini Notebook
- Google Antigravity
- GenSpark

### التثبيت

1. نزّل ملف ZIP من [صفحة الإصدارات](../../releases/latest).
2. فك ضغطه في مجلد دائم، لأن حذف المجلد أو نقله يوقف الإضافة.
3. افتح `chrome://extensions` في المتصفح.
4. فعّل **Developer mode** (وضع مطوّر البرامج).
5. اضغط **Load unpacked** (تحميل إضافة غير معبأة)، ثم اختر المجلد الذي يحتوي على الملف `manifest.json`.

### التحديث

التحديث يدوي: نزّل الإصدار الجديد، واستبدل به محتوى المجلد نفسه، ثم اضغط زر إعادة التحميل في بطاقة الإضافة داخل `chrome://extensions`.

### الخصوصية

تعمل الإضافة داخل متصفحك فقط. تقرأ نص الصفحة لتحديد اتجاهه، ولا تجمع أي بيانات ولا تحفظ محادثاتك ولا ترسلها إلى أي جهة. وتقتصر صلاحياتها على المواقع المدعومة، وعلى الصفحة الحالية عند الضغط على أيقونتها.

### إذا لم تعمل

- أعد تحميل الصفحة.
- من تفاصيل الإضافة في `chrome://extensions`، تأكد من أن **Site access** (الوصول إلى الموقع) يسمح لها بالعمل على الموقع.
- إن استمرت المشكلة، فافتح بلاغًا في تبويب Issues واذكر اسم الموقع، ولا ترفق محادثات خاصة.

</div>

---

## English

A Chrome extension that fixes the text direction of Arabic, and mixed Arabic and English, on AI chat sites.

### What it does

- Shows Arabic paragraphs right-to-left and leaves English left-to-right.
- Fixes headings, lists and tables, including the column order of Arabic tables.
- Works while a reply is still streaming.
- Keeps code blocks left-to-right and does not touch the input box.

### Supported sites

Claude, ChatGPT, Gemini, Google AI Studio, Google Search AI Mode, NotebookLM / Gemini Notebook, Google Antigravity, and GenSpark.

### Install

1. Download the ZIP from the [latest release](../../releases/latest).
2. Extract it to a permanent folder. The extension stops working if the folder is moved or deleted.
3. Open `chrome://extensions`.
4. Turn on **Developer mode**.
5. Click **Load unpacked** and select the folder that contains `manifest.json`.

### Update

Updates are manual: download the new release, replace the contents of the same folder, then click the reload button on the extension's card in `chrome://extensions`.

### Privacy

The extension runs only in your browser. It reads page text to work out its direction. It does not collect data, store your conversations, or send them anywhere. Its permissions cover only the supported sites, plus the current page when you click its icon.

### If it does not work

- Reload the page.
- In the extension's details at `chrome://extensions`, check that **Site access** allows it on that site.
- Still broken? Open an issue naming the site. Please do not attach private conversations.

### Development

There is no build step. See [DOCUMENTATION.md](DOCUMENTATION.md) for how it works and how to add a site.

---

[MIT License](LICENSE). This is an independent project, not affiliated with or endorsed by the companies whose sites it supports.
