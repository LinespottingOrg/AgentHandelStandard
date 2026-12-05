# -*- coding: utf-8 -*-
# 32 most widely spoken written languages (Ethnologue 2025 total speakers, dialects of one
# written standard merged; Chinese split by script), plus Swedish (home of AgentHandel) and Hebrew.
# fields: code, english name, script key, rtl, top arc, ribbon, tagline, "AI verification via", "VERSION"
L = [
 ('en','English','latn',0,'AGENTIC SHOPPING','VERIFICATION','Verified. Checked. Trusted.','AI VERIFICATION VIA','VERSION'),
 ('zh-Hans','Chinese (Simplified)','hans',0,'智能体购物','验证','已验证 · 已检测 · 可信赖','AI 验证请访问','版本'),
 ('hi','Hindi','deva',0,'एजेंटिक शॉपिंग','सत्यापन','सत्यापित। जाँचा गया। विश्वसनीय।','एआई सत्यापन:','संस्करण'),
 ('es','Spanish','latn',0,'COMPRAS AGÉNTICAS','VERIFICACIÓN','Verificado. Comprobado. Confiable.','VERIFICACIÓN POR IA EN','VERSIÓN'),
 ('ar','Arabic','arab',1,'التسوق الوكيلي','التحقق','موثَّق. مفحوص. موثوق.','تحقق بالذكاء الاصطناعي عبر','الإصدار'),
 ('fr','French','latn',0,'ACHATS AGENTIQUES','VÉRIFICATION','Vérifié. Contrôlé. Fiable.','VÉRIFICATION PAR IA SUR','VERSION'),
 ('bn','Bengali','beng',0,'এজেন্টিক কেনাকাটা','যাচাইকরণ','যাচাইকৃত। পরীক্ষিত। বিশ্বস্ত।','এআই যাচাই:','সংস্করণ'),
 ('pt','Portuguese','latn',0,'COMPRAS AGÊNTICAS','VERIFICAÇÃO','Verificado. Testado. Confiável.','VERIFICAÇÃO POR IA EM','VERSÃO'),
 ('ru','Russian','cyrl',0,'АГЕНТНЫЕ ПОКУПКИ','ВЕРИФИКАЦИЯ','Проверено. Протестировано. Надёжно.','ПРОВЕРКА ИИ НА','ВЕРСИЯ'),
 ('id','Indonesian','latn',0,'BELANJA AGENTIK','VERIFIKASI','Terverifikasi. Teruji. Tepercaya.','VERIFIKASI AI DI','VERSI'),
 ('ur','Urdu','arab',1,'ایجنٹک خریداری','تصدیق','تصدیق شدہ۔ جانچ شدہ۔ قابلِ اعتماد۔','اے آئی تصدیق بذریعہ','ورژن'),
 ('de','German','latn',0,'AGENTISCHES EINKAUFEN','VERIFIZIERUNG','Verifiziert. Geprüft. Vertrauenswürdig.','KI-PRÜFUNG ÜBER','VERSION'),
 ('ja','Japanese','jpan',0,'エージェント型ショッピング','検証','検証済み・確認済み・信頼できる','AI検証はこちら','バージョン'),
 ('mr','Marathi','deva',0,'एजंटिक खरेदी','पडताळणी','पडताळलेले. तपासलेले. विश्वासार्ह.','एआय पडताळणी:','आवृत्ती'),
 ('vi','Vietnamese','latn',0,'MUA SẮM QUA TÁC TỬ AI','XÁC MINH','Đã xác minh. Đã kiểm tra. Đáng tin cậy.','XÁC MINH AI TẠI','PHIÊN BẢN'),
 ('te','Telugu','telu',0,'ఏజెంటిక్ షాపింగ్','ధృవీకరణ','ధృవీకరించబడింది. తనిఖీ చేయబడింది. విశ్వసనీయం.','ఏఐ ధృవీకరణ:','వెర్షన్'),
 ('ha','Hausa','latn',0,'SAYAYYA TA WAKILAN AI','TABBATARWA','An tabbatar. An duba. Amintacce.','TABBATARWAR AI TA','SIGA'),
 ('tr','Turkish','latn',0,'AJANTİK ALIŞVERİŞ','DOĞRULAMA','Doğrulandı. Kontrol edildi. Güvenilir.','YAPAY ZEKÂ DOĞRULAMASI:','SÜRÜM'),
 ('pa','Punjabi','guru',0,'ਏਜੰਟਿਕ ਖਰੀਦਦਾਰੀ','ਤਸਦੀਕ','ਤਸਦੀਕਸ਼ੁਦਾ। ਜਾਂਚਿਆ। ਭਰੋਸੇਯੋਗ।','ਏਆਈ ਤਸਦੀਕ:','ਸੰਸਕਰਣ'),
 ('sw','Swahili','latn',0,'UNUNUZI WA KIWAKALA','UTHIBITISHO','Imethibitishwa. Imekaguliwa. Inaaminika.','UTHIBITISHO WA AI KUPITIA','TOLEO'),
 ('fil','Filipino','latn',0,'PAMIMILI NG AI AGENT','BERIPIKASYON','Napatunayan. Nasuri. Mapagkakatiwalaan.','AI BERIPIKASYON SA','BERSIYON'),
 ('ta','Tamil','taml',0,'ஏஜென்டிக் ஷாப்பிங்','சரிபார்ப்பு','சரிபார்க்கப்பட்டது. சோதிக்கப்பட்டது. நம்பகமானது.','AI சரிபார்ப்பு:','பதிப்பு'),
 ('zh-Hant','Chinese (Traditional)','hant',0,'智慧代理購物','驗證','已驗證 · 已檢測 · 值得信賴','AI 驗證請至','版本'),
 ('fa','Persian','arab',1,'خرید عامل‌محور','راستی‌آزمایی','تأییدشده. بررسی‌شده. قابل اعتماد.','راستی‌آزمایی هوش مصنوعی در','نسخه'),
 ('ko','Korean','kore',0,'에이전틱 쇼핑','검증','검증됨 · 확인됨 · 신뢰할 수 있음','AI 검증:','버전'),
 ('th','Thai','thai',0,'ช้อปปิ้งด้วยเอเจนต์','การยืนยัน','ยืนยันแล้ว ตรวจสอบแล้ว เชื่อถือได้','ตรวจสอบด้วย AI ที่','เวอร์ชัน'),
 ('jv','Javanese','latn',0,'BLANJA AGENTIK','VERIFIKASI','Wis diverifikasi. Wis dipriksa. Dipercaya.','VERIFIKASI AI ING','VERSI'),
 ('it','Italian','latn',0,'ACQUISTI AGENTICI','VERIFICA','Verificato. Controllato. Affidabile.','VERIFICA IA SU','VERSIONE'),
 ('gu','Gujarati','gujr',0,'એજન્ટિક શોપિંગ','ચકાસણી','ચકાસાયેલ. તપાસાયેલ. વિશ્વસનીય.','એઆઈ ચકાસણી:','આવૃત્તિ'),
 ('am','Amharic','ethi',0,'የወኪል ግብይት','ማረጋገጫ','የተረጋገጠ። የተፈተሸ። የታመነ።','የAI ማረጋገጫ በ','ስሪት'),
 ('kn','Kannada','knda',0,'ಏಜೆಂಟಿಕ್ ಶಾಪಿಂಗ್','ಪರಿಶೀಲನೆ','ಪರಿಶೀಲಿಸಲಾಗಿದೆ. ಪರೀಕ್ಷಿಸಲಾಗಿದೆ. ವಿಶ್ವಾಸಾರ್ಹ.','ಎಐ ಪರಿಶೀಲನೆ:','ಆವೃತ್ತಿ'),
 ('pl','Polish','latn',0,'ZAKUPY AGENTOWE','WERYFIKACJA','Zweryfikowano. Sprawdzono. Zaufane.','WERYFIKACJA AI NA','WERSJA'),
 # extras
 ('sv','Swedish','latn',0,'AGENTISK HANDEL','VERIFIERING','Verifierad. Kontrollerad. Pålitlig.','AI-VERIFIERING VIA','VERSION'),
 ('he','Hebrew','hebr',1,'קנייה אגנטית','אימות','מאומת. נבדק. אמין.','אימות AI דרך','גרסה'),
]
TOP32 = [x[0] for x in L[:32]]
