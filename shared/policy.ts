export const policyVersion = '2026-11-24.2';
export type PolicyKind = 'terms' | 'privacy' | 'rules' | 'deletion' | 'support';
export type PolicyLanguage = 'tr' | 'en';
export const policyTitles = {
  tr:{terms:'Kullanıcı sözleşmesi',privacy:'Gizlilik ve KVKK aydınlatma metni',rules:'Topluluk kuralları',deletion:'Hesap ve veri silme',support:'Destek ve hak talepleri'},
  en:{terms:'Terms of use',privacy:'Privacy notice',rules:'Community guidelines',deletion:'Account and data deletion',support:'Support and privacy requests'}
};
export const policyText:Record<PolicyLanguage,Record<PolicyKind,string[]>> = {
  tr:{
    terms:[
      'Türkiye’deki ilk beta sürümü 18 yaşını doldurmuş kullanıcılara yöneliktir.',
      'Akışı görmek ve topluluğa katılmak için hesabına giriş yapman gerekir. Bu cihazda daha önce misafir olarak yaptığın paylaşımlar, hesap açtığında veya giriş yaptığında hesabına taşınır.',
      'Alınır mı? ürünler hakkında soru sormana, oy vermene ve satın alma deneyimlerini paylaşmana imkân verir. Ürün fiyatını, satıcıyı ve güncel koşulları satın almadan önce kontrol et. Satış ve ödeme işlemlerini satıcıyla yaparsın.',
      'Hesap bilgilerini ve kurtarma anahtarını koru. Başka bir kişinin kimliğine bürünme. Ticari bir bağın, hediye ürünün veya sponsorlu önerin varsa bunu paylaşımında açıkça belirt.',
      'Paylaştığın içeriğin hakları sende kalır. Hizmeti sunmak için içeriğini uygulamada saklama, boyutlandırma ve diğer kullanıcılara gösterme izni verirsin. Yüklediğin içerik ve fotoğraflar için gerekli haklara sahip olmalısın.',
      'Topluluk kuralları bu sözleşmenin parçasıdır. Şikâyet halinde içerik incelenebilir, görünürlüğü kaldırılabilir veya hesabın kullanımı sınırlandırılabilir. Destek kanalından karara itiraz edebilirsin.',
      'Hesabını silebilir ve hizmeti kullanmayı bırakabilirsin. Önemli koşul değişiklikleri yeni sürüm olarak gösterilir. Yaşadığın ülkedeki emredici tüketici ve kişisel veri hakların saklıdır.'
    ],
    privacy:[
      'Uygulamayı kullanırken oturum kimliğini, seçtiğin profil adını ve hesap açarsan e-postanı elektronik olarak alırız. Şifreler tuzlanarak özetlenir. Google ile giriş seçilirse doğrulanmış e-posta, profil adı ve Google hesap kimliği alınır. Bunlar hesabı oluşturma, oturum açma ve sözleşmeyi yürütme amaçlıdır.',
      'Apple ile giriş seçilirse hesabını eşleştirmek için Apple hesap kimliği ve paylaştığın e-posta adresi kullanılır. Apple gerçek adresini gizlemek için bir yönlendirme adresi verebilir. İlk girişte paylaştığın ad, profil adı olarak kullanılabilir. Apple bağlantısını hesap silindiğinde kaldırmak için yenileme belirteci şifreli saklanır ve bağlantı kaldırıldığında silinir.',
      'Soru, fiyat, fotoğraf, yorum, deneyim ve puanlarını topluluğa göstermek için işleriz. Profil adı ve varsa avatar paylaşımlarınla birlikte görünür. Oylar ve yanıtlar teknik kullanıcı kimlikleriyle eşleştirilir. İsteğe bağlı yaş aralığı, cinsiyet ve ilgi alanları yanıt tercihlerini uygular. Yaş aralığı ve cinsiyet, profilde ayrıca izin verirsen soru ve yorumlarının yanında görünür. Bu izni profilden kapatabilirsin. Kaydedilen ürünler, takipler, engeller ve bildirimler kişisel hesabına bağlıdır.',
      'Dil, görünüm ve oturum tercihi cihazda saklanır. Otomatik dil için hizmet sağlayıcısı sunuyorsa ülke kodu, aksi halde cihazın saat dilimi ve bölgesi kullanılır. Bağlantı adresi kötüye kullanım sınırlandırması sırasında geçici olarak işlenebilir. Bir görsel veya ürün için harici bağlantı kullanırsan ilgili site bağlantı bilgilerini alabilir.',
      'E-posta doğrulaması ve e-postayla kurtarma kullanılırsa gönderim hizmeti adresini ve tek kullanımlık kodu işler. Hata raporuna cihaz bilgisi eklemeyi seçersen uygulama sürümü, cihaz modeli ve işletim sistemi rapora eklenir. Otomatik hata bildirimi isteğe bağlıdır. Hata türü ile bu teknik bilgileri destek ekibine iletir. Bu tercihi profilde kapatabilirsin.',
      'Android çökme raporlarını açarsan, uygulama yeniden açıldığında çökme izi, uygulama sürümü, cihaz ve işletim sistemi bilgileri ile kurulum kimlikleri Google Firebase Crashlytics’e gönderilir. Bu tercih cihazda saklanır ve profilden kapatılabilir. Google bu raporları ve ilişkili kimlikleri 90 gün sakladıktan sonra silme sürecini başlatır.',
      'Hesap ve talep ettiğin topluluk özellikleri için önerilen hukuki sebep sözleşmenin kurulması veya ifasıdır (KVKK m. 5/2-c). Güvenlik ve kötüye kullanım incelemelerinde hak ve özgürlüklerinle dengelenen meşru menfaat (m. 5/2-f), hak taleplerinde hakkın tesisi, kullanılması veya korunması (m. 5/2-e), zorunlu kayıt ve yanıtlar için ilgili hukuki yükümlülük (m. 5/2-ç) değerlendirilir. Gerçek yayıncının bu eşleştirmeleri yayından önce doğrulaması gerekir.',
      'Paylaşmak istediğin içerik diğer kullanıcılara iletilir. Seçtiğin giriş yöntemi, barındırma, yetkili destek personeli ve kanunen yetkili makamlar ilgili amaç için gerekli verilere erişebilir. Yurt dışı aktarımının kapsamı, ülkeler ve uygun aktarım mekanizması gerçek sağlayıcılar belirlendiğinde açıklanmalıdır.',
      'Hesap silindiğinde etkin veritabanındaki profil, oturumlar, sorular ve bunlarla ilişkili katkılar kaldırılır. Başvuru ve güvenlik kayıtları ayrı yönetilir. Üretim yedeklerinin, destek başvurularının ve kanunen saklanacak kayıtların süreleri yayın öncesinde belirlenmelidir.',
      'KVKK m. 11 kapsamında verilerinin işlenip işlenmediğini, amacını ve alıcılarını öğrenme, düzeltme ve şartları varsa silme veya yok etme, alıcılara bildirim isteme, otomatik analiz sonucuna itiraz ve zararın giderilmesini isteme hakların vardır. Destek ve hak talepleri sayfasından başvurabilirsin. Türkiye’de usulüne uygun başvurular en geç 30 gün içinde yanıtlanır.'
    ],
    rules:[
      'Gerçek deneyimini paylaş. Sahte oy, gizli reklam, spam, dolandırıcılık ve yanıltıcı ürün bağlantısı paylaşma.',
      'Tehdit, taciz, nefret söylemi, cinsel istismar, çocukların güvenliğini tehlikeye atan içerik ve başkasına ait özel bilgileri paylaşmak yasaktır. Fotoğraf eklerken yüz, adres, telefon ve sipariş bilgilerini kontrol et.',
      'Soru veya yorumdan içeriği bildirip yazarı engelleyebilirsin. Diğer içerikler, hak ihlalleri ve itirazlar için destek formuna içeriğin yerini ve gerekçeni yaz. Başkalarının telif veya marka haklarını ihlal eden içeriği kaldırmak için hak sahibinin veya temsilcisinin iletişim ve eser bilgilerini iletmesi gerekir.'
    ],
    deletion:[
      'Profil → Hesap ayarları → Hesabımı sil yolunu izle ve onay alanına SİL yaz. Önceki misafir profilini ve paylaşımlarını aynı cihazdaki giriş ekranından silebilirsin.',
      'Uygulamaya erişemiyorsan aşağıdaki formdan hesabınla ilişkili e-posta adresini kullanarak silme talebi ilet. Ekip sahipliği doğruladıktan sonra işlem yapar. Şifre veya kurtarma anahtarını gönderme.',
      'Silme işlemi oturumları, profilini, kendi sorularını, bu sorulardaki yanıtları, başka sorulardaki katkılarını ve ilişkili yüklemelerini etkin veritabanından kaldırır. Başkalarının bağımsız paylaşımları kendi hesaplarına aittir. Talep kayıtları ve yedeklerin saklama koşulları gizlilik metninde açıklanır.'
    ],
    support:['Hesap desteği, veri erişimi veya düzeltme, telif bildirimi, güvenlik şikâyeti ve moderasyon itirazı için formu kullan. İçeriği bulabilmemiz için ürün veya soru adını ve gerekçeni yaz. Gerektiğinde sana ulaşabilmemiz için erişebildiğin bir e-posta adresi kullan. Şifre, kurtarma anahtarı veya kimlik belgesi yükleme.']
  },
  en:{
    terms:[
      'The initial beta in Türkiye is for people aged 18 and over.',
      'You need to sign in to view the feed and participate in the community. Any previous guest contributions on this device are transferred to your account when you register or sign in.',
      'Alınır mı? lets people ask about products, vote and share buying experiences. Check the current price, seller and terms before buying. Purchases and payments take place with the seller.',
      'Protect your credentials and recovery key. Do not impersonate other people. Disclose commercial relationships, free products and sponsorships in your recommendations.',
      'You keep the rights to your content. You permit us to store, resize and display it to the community to operate the service. You must have permission to share the text and photos you upload.',
      'The community guidelines form part of these terms. We may review reports, restrict access to content or suspend an account. You can appeal through Support.',
      'You may delete your account and stop using the service. Material changes are presented as a new version. Mandatory consumer and privacy rights in your jurisdiction still apply.'
    ],
    privacy:[
      'We receive a session identifier, your chosen display name and, if you register, an email address electronically. Passwords are salted and hashed. If you choose Google sign-in, we receive your verified email, name and Google account identifier to create and operate your account.',
      'If you choose Sign in with Apple, we use your Apple account identifier and the email you share to identify your account. Apple may supply a relay address to hide your real address. We can use the name you share on your first sign-in as your display name. We encrypt the refresh token needed to revoke your Apple authorization when you delete your account and remove it after revocation.',
      'We process questions, prices, photos, comments, experiences and ratings to show them to the community. Posts show your display name and optional avatar. Votes and replies are linked to technical user IDs. Optional age range, gender and interests apply audience settings. Your age range and gender appear alongside questions and comments only if you enable that option. You can turn it off in your profile. Saved items, follows, blocks and notifications belong to your profile.',
      'Your device stores a session credential, language and appearance preferences. Automatic language uses a country code supplied by the hosting service when available, then the device time zone or region. Connection addresses may be processed temporarily to limit abuse. External image and product links can disclose connection information to their hosts.',
      'If you use email verification or recovery, our delivery provider processes your email address and one-time code. You can include app version, device model and operating system in a bug report. Automatic app error reports are optional and share the error type and those technical details with support. You can turn them off in your profile.',
      'If you enable Android crash reporting, the crash trace, app version, device and operating system information and installation identifiers are sent to Google Firebase Crashlytics when you reopen the app. This setting is stored on the device and can be turned off in your profile. Google retains these reports and associated identifiers for 90 days before beginning deletion.',
      'Proposed grounds under Turkish Law No. 6698 are contract performance for requested account and community features (Article 5/2-c), balanced legitimate interests for security and abuse prevention (5/2-f), establishing or protecting rights for claims (5/2-e), and legal obligations where applicable (5/2-ç). The actual operator must verify these grounds for release.',
      'Content you share is disclosed to other users. Your chosen sign-in provider, hosting provider, authorized support staff and legally authorized authorities may receive data needed for their roles. The operator must confirm actual providers, countries and international transfer safeguards before launch.',
      'Deleting an account removes its active profile, sessions, posts and associated contributions from the live database. Support and security records are handled separately. Production backup lifetimes and retention periods for requests and legally required records must be set before release.',
      'Under Article 11 of Turkish Law No. 6698 you can ask whether and why data is processed, who receives it, request correction or eligible erasure and recipient notification, object to an adverse result based on automated analysis and seek compensation. Use Support and privacy requests. Properly submitted Turkish requests are answered within 30 days. Other rights may apply where you live.'
    ],
    rules:[
      'Share genuine experiences. Fake votes, undisclosed advertising, spam, scams and misleading product links are prohibited.',
      'Threats, harassment, hate, sexual exploitation, content that endangers children and disclosure of someone else’s private information are prohibited. Check photos for faces, addresses, phone numbers and order details before posting.',
      'Report a question or reply and block its author from the content. For other material, rights complaints and appeals, describe where the content appears and why in the support form. Rights holders or their representatives should include contact details and identify the work and disputed content.'
    ],
    deletion:[
      'Go to Profile → Account settings → Delete my account and type DELETE. You can delete an older guest profile and its contributions from the sign-in screen on the same device.',
      'If you cannot access the app, submit the form below with the email associated with your account. The team will verify ownership before deletion. Never submit your password or recovery key.',
      'Deletion removes your sessions, profile, questions, replies on those questions, contributions elsewhere and associated uploads from the active database. Independent posts by other people belong to them. The privacy notice covers request records and backups.'
    ],
    support:['Use this form for account support, privacy access or correction, copyright complaints, safety reports and moderation appeals. Identify the product or question and explain your request. Give an email where the team can reach you. Do not send a password, recovery key or identity document.']
  }
};
