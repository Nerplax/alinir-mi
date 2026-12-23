# Alınır mı? · Yayın hazırlığı

4 Aralık 2026 · Türkiye öncelikli, Türkçe ve İngilizce alfa

Android ve iPhone yerel önizlemesinde ilk kullanıcı testi başarılı. İlk Türkiye betası bireysel yayıncı hesabıyla ve 18+ hedefiyle planlanıyor. **0.1.10 Çökme Testi** APK’sı ayrı test kimliğiyle internet betasına bağlanır. İmzalı **0.1.10** Play paketi iç test için hazır. Hesap doğrulaması, güncel mağaza paketleriyle cihaz testleri ve aşağıdaki yayın koşulları bekliyor. Türkiye dışındaki ilk ülkeler henüz belirlenmedi.

## 4 Aralık backend kapanışı

- [x] Yönetici panelinde şikâyet, destek talebi ve işlem geçmişinin eski kayıtları sayfalanıyor. Aynı tarihe sahip kayıtlar, açık ve kapatılan talepler, sayfa geçişi ve kayıt sınırı otomatik testten geçti.
- [x] Sunucu istek gövdesini okuduktan sonra oturumu, fotoğraflı işlemi kaydetmeden önce de güncel yayın yetkisini kontrol ediyor. Hesap silme taleplerini işleyen `scripts/review.mjs` sunucu paketine dahil edildi. 46 backend testi, TypeScript kontrolü ve dağıtım paketi provası geçti.
- [x] Railway’de güncelleme etkin. API başlamadan önce `/data/backups/before-beta-backend-20261204.sqlite` alındı ve bütünlüğü doğrulandı. Sağlık, sözleşme, gizlilik, hesap silme ve destek sayfaları HTTP 200 döndürdü. Akış ve yönetici paneli oturumsuz istekleri HTTP 401 ile reddetti.
- [x] Railway kayıtlarında 1–4 Aralık arasındaki dört günlük Tigris yedeği başarılı görünüyor. Yeni sürüm aynı günün mevcut yedeğini korudu.

Beta için mevcut altyapıyla tamamlanabilen teknik backend işleri kapandı. Canlı e-posta kurtarma için doğrulanmış gönderen, iOS için Apple üyeliği ve APNs, Play dağıtımı için hesap doğrulaması bekliyor. Yayıncı ve destek bilgileri, moderasyon sorumluluğu, veri saklama süreleri ve 18+ doğrulama kapsamı yayın öncesinde kesinleşecek.

## 1 Aralık backend durumu

- [x] **Canlı API güncellemesi.** Railway’de dağıtım öncesinde `/data/backups/before-offsite-20261201.sqlite` kopyası alındı ve bütünlüğü kontrol edildi. Yeni dağıtım etkin. Canlı `/health`, gizlilik ve hesap silme sayfası HTTP 200 döndürdü. Akış ve yönetici paneli oturumsuz istekleri HTTP 401 ile reddetti.
- [x] **Canlı yönetici paneli.** Yönetici telefonu eşleştirildi ve HTTPS paneli Railway’de mühürlü değişkenlerle açıldı. Yönetici, doğrulama sonrası şikâyet ekranına girdiğini doğruladı. 30 dakikalık oturumla ekran, fotoğraf ve form işlemlerinin tekrar parola istemeden çalışması, oturum kapatılınca erişimin iptal edilmesi otomatik testten geçti.
- [x] **Şifreli yedek ve yerel geri yükleme.** Şifreli arşivden dönüş denendi. Yanlış anahtar, değiştirilmiş arşiv ve hedef dosyanın üzerine yazma reddedildi.
- [x] **Kategoriye göre katkılar.** Profildeki açılır bölüm, faydalı yanıt ve tepki sayılarını kategoriye göre ayrı gösteriyor. Yorum kartında yorum sahibinin o kategorideki faydalı yanıt sayısı görülüyor. Yerel web önizlemesinde iki kategori, TR/EN dil değişimi ve yorum kartı doğrulandı.
- [x] **Android telefon bildirimleri.** 0.1.9 ile yorum ve hedef fiyat bildirimleri fiziksel Android telefona ulaştı. Kullanıcı 800 TL fiyat bildirimine dokununca doğru sorunun açıldığını doğruladı. Geçici fiyat testi ilanı ve hesabı silindi, oturum iptal edildi.
- [x] **Geçici tanılama temizliği.** Fiyat testi için kullanılan başlangıç tanılaması ve ayrıntılı gönderim kaydı canlı dağıtımdan çıkarıldı. Railway sağlık kontrolü, gizlilik ve destek sayfaları çalıştı. Canlı yönetici paneli oturumsuz isteği reddetti.
- [x] **Google yeniden giriş.** Android’de Google’la kayıt ve aynı Google hesabıyla çıkış sonrası yeniden giriş doğrulandı. Testçi grubunu büyütürken Google erişim ayarları ayrıca kontrol edilecek.
- [x] **Akış sayfalaması sunucuda.** Railway’e dağıtım öncesi yeni SQLite yedeği doğrulandı. Canlı API’de hesap erişimi, birinci ve ikinci sayfa, Tümü ve İlgi alanlarım akışı kontrol edildi. Geçici test hesabı silindi.
- [x] **Akış sayfalaması ön yüzde.** İlk 20 soru açılır ve son kartlara yaklaşınca sıradaki sayfa alınır. Tümü ve İlgi alanlarım kendi kaydırma konumlarını korur. 42 sorulu yerel web testinde son kart, akışlar arasında dönüş, soru detayı ve kesilen sayfa ya da yenilemenin tekrar denenmesi doğrulandı. Güncel Android ve iPhone paketlerinde fiziksel cihaz testi bekliyor.
- [x] **Otomatik dış yedek kodu.** Railway’deki API, S3 uyumlu depoya günlük şifreli SQLite arşivi gönderebiliyor. Yerel S3 denemesinde gönderim, aynı günün yedeğini koruma ve arşivi ayrı dosyaya geri yükleme doğrulandı.
- [x] **Railway izleme panosu.** İşlemci, bellek, disk, ağ çıkışı ve hata kayıtları görünür.
- [x] **Dış kesinti alarmı.** Better Stack ücretsiz planda canlı `/health` uç noktasını üç dakikada bir denetliyor. İlk sonuç `Up`. Better Stack’in test alarmı gelen kutusuna ulaştı. Canlı hizmet çalışırken test edildi.
- [x] **Android Crashlytics test paketi.** Cihazda isteğe bağlı gönderim eklendi. 0.1.10 ARM64 APK’sı derlendi ve 0.1.9 ile aynı imzayı taşıyor. Paket varsayılanı kapalı. [APK](release/android/alinir-mi-cokme-testi-0.1.10-arm64.apk)
- [x] **İlk Android çökme raporu.** Fiziksel Android telefonda test çökmesi ve yeniden açma sonrasında Firebase’de `Alinir Mi Crashlytics test` olayı göründü. Pano 0.1.10 (11) sürümünde bir çökme kaydetti. [Firebase raporu](https://console.firebase.google.com/project/alinir-mi-bildirim/crashlytics/app/android:com.alinirmi.app.localtest/issues/5f223e595e38892c85116385b077dacc)
- [x] **Google Play iç test paketi.** 0.1.10 AAB mevcut Play yükleme anahtarıyla imzalandı. Uygulama kimliği, sürüm kodu 11, HTTPS beta sunucusu, Crashlytics varsayılan ayarı ve 16 KB hizalaması doğrulandı. [İmzalı AAB](release/android/alinir-mi-0.1.10-play-internal-arm64.aab)
- [ ] **Play adres doğrulaması ve mağaza testi.** 4 Aralık kontrolünde **Geliştirici doğrulama** destek kaydı açıktı. Gmail’de 1 Aralık tarihli otomatik alındı mesajı görüldü. Google, ödeme profiliyle eşleşen tam adresi gösteren güncel bir belge istiyor ve uygulama oluşturma kapalı. Barkodlu ikametgâh belgesinin kabulü veya sigorta ekstresi için yükleme kanalı destekten teyit edilecek. Hesap doğrulamasından sonra paket iç teste alınacak, çökme raporu sınanacak ve Veri Güvenliği beyanı tamamlanacak. [Beyan taslağı](release/android/GOOGLE-PLAY.md) · [Google Play Türkiye belge listesi](https://support.google.com/googleplay/android-developer/answer/15633622?co=GENIE.CountryCode%3DTR&hl=en)
- [x] **Tigris dış depo denemesi.** Frankfurt’ta açılan özel Standard depoya sentetik SQLite verisinin şifreli arşivi yüklendi. İndirilen arşivin SHA-256 değeri ve geri yüklenen örnek veri eşleşti. Kimliksiz dosya isteği HTTP 403 döndürdü.
- [x] **Canlı dış yedek bağlantısı.** Railway, ilk şifreli beta arşivini 1 Aralık’ta Frankfurt’taki özel Tigris deposuna otomatik yükledi. Yaklaşık 1,11 MB arşiv indirildi, canlı dosyadan ayrı açıldı ve SQLite bütünlüğü doğrulandı. Depo oturumsuz isteği HTTP 403 ile reddetti. İlk yedek 17.52’de alındı. Normal zamanlama her gün 05.00 Türkiye saati, saklama süresi yedi gün. Railway anahtarı yalnız yedek dizinine yazabiliyor. Şifreleme anahtarının kurtarma kopyası kurulum bilgisayarında DPAPI ile korunuyor.
- [ ] **E-postayla hesap kurtarma.** Alan adı ve Resend göndereni doğrulandıktan sonra gerçek adresle doğrulama ve parola sıfırlama test edilecek.
- [ ] **iPhone kabul testi.** Apple Developer üyeliği sonrası APNs, TestFlight, Apple ile giriş, hesap silme ve fiziksel cihaz bildirimleri sınanacak.
- [ ] **Yayın işletimi.** Moderasyon sorumlusu, destek bilgileri ve veri saklama süreleri açık. 18+ yaş doğrulamasının teknik kapsamı ve mağaza paketleriyle son cihaz kontrolleri yayın listesinde.

45 backend testi, TypeScript kontrolü ve web derlemesi geçti. 2.500 sentetik soru ve 10 eşzamanlı istekle aynı bilgisayarda yapılan ölçümde tam `/state` yanıtı yaklaşık 942 KB, 20 soruluk `/feed` sayfası 7,6 KB tuttu. Gecikmenin %95 dilimi sırasıyla 246 ms ve 8 ms idi. Bu ölçüm ayrı API isteklerine ait. Uygulama arama, sıralama ve ürün profili için tam `/state` verisini almaya devam ediyor.

Ön yüz geliştirmesine geçildi. Yayın için Play adres doğrulaması, doğrulanmış e-posta göndereni, Apple Developer üyeliği, yayıncı ve destek bilgileri, moderasyon ve veri saklama kararları ile 18+ doğrulama kapsamı açık.

## Alan bazında teknik durum

| Alan | Durum |
| --- | --- |
| Uygulama ve yönetim | Fotoğraf düzenleme, fiyatın görüldüğü tarih, topluluk onayı, bildirim merkezi ve şikâyet sonucu hazır. Yönetici canlı panelin şikâyet ekranına iki adımlı girişle erişti. Hata bildirimleri ve şikâyetler panelden yönetilebilir. |
| Android telefon bildirimleri | Firebase’deki mağaza ve yerel test paketlerine Expo’da FCM servis hesabı bağlandı. 0.1.9 APK’sında Firebase kimliği ve gönderen numarası doğrulandı. Expo gönderim doğrulaması etkin ve hesapla sınırlı Viewer anahtarı Railway’de mühürlü. Fiziksel Android cihaz yorum ve hedef fiyat bildirimlerini aldı. Hedef fiyat bildirimi doğru soruyu açtı. İki testin geçici içerik ve hesapları temizlendi. [Android test APK’sı](release/android/alinir-mi-bildirim-test-0.1.9-arm64.apk) |
| iPhone | İmzalı güncel iOS paketi, Apple ile giriş ve hesap silme testi, APNs ve gerçek cihazdan teslimat testi açık. Apple Developer hesap erişimi gerekli. |
| İnternet betası | Güncel API 1 Aralık’ta mevcut Railway hizmetinde dağıtıldı. HTTPS sağlık ve belge sayfaları çalışıyor. Önceki canlı provada iki hesap arasında fotoğraflı soru, Alma oyu ve hedef fiyat, uygulama içi yorum bildirimi ve bildirim okundu işareti doğrulandı. Geçici soru ve test hesapları silindi. Google girişi sunucuda etkin. |
| E-postayla kurtarma | Kod üretimi, doğrulama ve tek kullanımlık şifre yenileme test sağlayıcısıyla doğrulandı. Resend’de doğrulanmış gönderen alanı ve Railway gizli ayarları gerekli. |
| Yedek | Railway kalıcı diskindeki dağıtım öncesi kopya doğrulandı. Frankfurt’taki özel Tigris deposunda günlük şifreli arşivleme etkin, arşivler yedi gün saklanıyor. İlk canlı arşiv ayrı bir SQLite dosyasına geri yüklendi ve bütünlük kontrolünden geçti. Kurulum ve geri yükleme komutları [README’de](README.md). |
| Mağaza ve yayın | Play hesap doğrulaması ve güncel iç test paketi, Apple üyeliği ve TestFlight, gerçek yayıncı/destek bilgileri, yaş doğrulamasının teknik kapsamı ve son veri beyanları kapanış adımlarıdır. Karar verilene kadar SMS, Facebook ve kişi takibi beta dışındadır. |

## Şu anki adım

1. **Bireysel geliştirici hesapları.** Play Console, son kontrolde kimlik doğrulaması için **İşlem gerekli** ve **Başla** gösteriyor. Hesap sahibinden resmî belge yüklemesi isteniyor. Telefon doğrulaması bu adıma bağlı, **Uygulama oluştur** kapalı. Apple Developer Program üyeliği bekliyor. Android mağaza metinleri, tanıtım görseli, form taslakları ve ilk test senaryoları [Google Play hazırlık dosyasında](release/android/GOOGLE-PLAY.md). [Google kimlik doğrulama rehberi](https://support.google.com/googleplay/android-developer/answer/10841920?hl=tr) · [Cihaz doğrulama rehberi](https://support.google.com/googleplay/android-developer/answer/14316361?hl=tr) · [Apple üyelik](https://developer.apple.com/programs/enroll/)
2. **18+ kayıt akışının kapsamı.** Türkiye’de düzenleme kapsamındaki sosyal ağ sağlayıcıları 15 yaşın altına hizmet sunamaz. 15–17 yaşa hizmet sunulacaksa ayrıştırılmış deneyim ve ebeveyn kontrolü gerekir. Uygulamada fotoğraflı soru, oy ve yorum temel işlevler olduğundan, sosyal etkileşimin yalnızca yan özellik olduğu platformlara ilişkin istisnaya güvenmeden sınıflandırmayı teyit et. Kapsama giriyorsa 18+ hedefi hesap oluştururken e-Devlet yaş belirtecini doğrulama gereğini kaldırmaz. Teknik rehberi yetkili kurumdan edin ve misafir akışı için de hangi erişimin mümkün olduğunu doğrula. İlk açılıştaki ve sözleşmedeki 18+ ifadesi beta koşulunu duyurur. Teknik doğrulama bu sürümde bekliyor. [Resmî Gazete yaş doğrulama yönetmeliği, md. 6–9, 12](https://www.resmigazete.gov.tr/eskiler/2026/10/20261010-15.pdf) · [BTK sosyal ağ sağlayıcı usul ve esasları](https://www.btk.gov.tr/uploads/boarddecisions/sosyal-ag-saglayici-hakkinda-usul-ve-esaslar/119-06-sosyal-ag-saglayici-hakkinda-usul-ve-esaslar-28-03-2023-id.pdf)
3. **İnternet denemesi.** Railway deneme hizmeti ve 500 MB kalıcı disk kuruldu. HTTPS üzerinden fotoğraflı soru, ikinci oturumdan Alma oyu ve hedef fiyat çalıştı. Sunucu yeniden başlatılınca soru, fotoğraf ve fiyat erişilebilir kaldı. Geçici test oturumları ve içerik silindi. 27 Kasım’da sağlık uç noktası ve Türkçe kullanıcı sözleşmesi HTTP 200 döndürdü. Gerçek yayıncı bilgileri, destek adresinin yapılandırılması, saklama süreleri ve barındırma bölgesine göre veri aktarımı değerlendirmesi bekliyor. [Test sunucusu ve Android hazırlığı](release/android/GOOGLE-PLAY.md)
4. **Google ile kayıt ve giriş.** 27 Kasım’da Google Cloud’da `alinir-mi-516016` projesi ve `Alinir Mi Beta Web` istemcisi oluşturuldu. Son kontrol edilen Google Auth Platform durumu **External / Testing**. Hesap sahibi test listesine eklendi. İstemci ayarları Railway’e uygulandı. Canlı testte Google oturum açma sayfasına yönlendirme, dönüş adresi ve `openid`, `email`, `profile` kapsamları doğrulandı. Türkçe ve İngilizce gizlilik sayfalarında Google’dan alınan hesap verileri açıklanıyor. Android’de ilk Google girişi ve çıkış sonrası aynı Google hesabına dönme doğrulandı. Daha geniş tester erişimi dağıtım aşamasında kontrol edilecek. [Google Auth Platform kurulumu](https://support.google.com/cloud/answer/15544987)
5. **Apple ile kayıt ve giriş.** iPhone için yerel Apple düğmesi, sunucuda kimlik doğrulama ve hesap silme sonrası Apple yetkisini kaldırma eklendi. Geçici Apple hatalarında silinen hesabın yetkisini kaldırma işlemi şifreli kayıtla yeniden deneniyor. Türkçe ve İngilizce gizlilik metinleri kaynakta güncellendi. iOS’ta Google düğmesi, Apple girişi de kullanılabilir olduğunda görünür. Apple Developer üyeliği, [README’deki](README.md) sunucu ayarları, imzalı iOS paketi ve cihaz testi bekliyor. [Apple inceleme kuralları](https://developer.apple.com/app-store/review/guidelines/#login-services)

## Uygulamaya eklenenler

| Kullanıcı ne yapabilir? | Nereden? |
| --- | --- |
| Profil oluşturmadan sözleşmeyi, aydınlatma metnini ve topluluk kurallarını okuyabilir | İlk açılış ekranı ve herkese açık web sayfaları |
| Koşulları kabul edebilir | Sürüm, dil ve zaman sunucuda saklanır. Güncel kabul olmadan sunucu yeni gönderi veya kayıt almaz. Aydınlatma metni için ayrı bir açık rıza beyanı alınmaz. |
| Bir soruyu veya yanıtı bildirebilir, kullanıcıyı engelleyebilir ve engeli kaldırabilir | Soru veya yanıt → Bildir veya engelle. Engeli kaldırma Profil bölümünde |
| Hesabını veya önceki misafir katkılarını silebilir | Profil → Hesap ve güvenlik → Hesabımı sil. Önceki misafir profili ve katkıları giriş ekranından silinebilir. |
| Uygulamayı açmadan silme, destek, telif, gizlilik ve itiraz talebi oluşturabilir | Sunucudaki `/legal/deletion` ve `/legal/support`. Başvuruya referans numarası verilir. Silme talebini ekip, hesap sahipliğini doğruladıktan sonra işler. |
| Hesabıyla akışı açabilir | İlk açılışta koşulları inceleyip giriş yapar veya hesap açar. Sunucu akış, oy, paylaşım ve fotoğraf erişiminde oturumu kontrol eder. Önceki misafir katkıları aynı cihazda giriş veya kayıt sırasında hesabına taşınır. |

## Beta arayüz güncellemesi

| Alan | Değişiklik |
| --- | --- |
| Görünüm ve giriş | Açılış, e-posta ile giriş, kayıt ve üçüncü taraf giriş düğmeleri sadeleştirildi. Sistem, açık ve koyu modların yanında Petrol, Okyanus, Lavanta ve Kehribar paletleri var. Geçişler solma, kayma veya kapalı olarak seçilebilir. Cihazın hareket azaltma ayarı desteklenir. |
| Profil ve güvenlik | Profilde hesap, görünüm ve dil, alışveriş ve takipler, destek ve gizlilik gruplandı. Düzenleme ekranında değişiklik oluşunca kaydetme düğmesi altta sabit görünür. E-posta ile kayıtlı hesaplar mevcut şifrelerini doğrulayıp yeni şifre belirleyebilir. Yeni şifre diğer oturumları kapatır ve kurtarma anahtarı yenilenir. |
| Kayıt sonrası tercihler | Yaş aralığı, cinsiyet ve ilgi alanları yeni kayıt sonrasında sunulur. Kullanıcı bu adımı atlayabilir ve profilden düzenleyebilir. Yaş aralığı ve cinsiyet varsayılan olarak gizlidir. Kullanıcı görünürlüğü açtığında soru ve yorumlarında adının yanında görünür. |
| İlan ve kategori | Soru formu Ürün ve Soru adımlarına ayrıldı. Adımlar arasında girilen metin ve seçilen fotoğraflar korunur. Ana ve alt kategoriler ikonlu, alfabetik listelere alındı. Marka arama ve elle giriş tek seçicide bulunur. Özellik alanı seçilen kategoriye göre örnek verir. Ürün adları marka ve model birlikte gösterilir. İlan sahibi kendi sorusunu düzenleyebilir veya silebilir. Tek ürünlü ilanın fiyat değişikliği önceki oyları koruyan fiyat geçmişi akışından yapılır. |
| Fotoğraflar ve karşılaştırma | Soru, karşılaştırmanın her ürünü, yorum, muadil, tercih gerekçesi, deneyim, aylık değerlendirme ve ürün galerisi altı fotoğrafı destekler. Avatar bir profil fotoğrafı kullanır. Galeri yatay gezilir ve tam ekranda yakınlaştırılabilir. Tam ekran, normal büyütmede dikey kaydırmayla kapanır. Karşılaştırmada seçilen fotoğrafın ürünü, fiyatı ve varsa özellikleri birlikte görünür. Ürün kapağı aynı kategori, marka ve model için en çok etkileşim alan fotoğraflı sorudan seçilir. |
| Akış ve keşif | Akış, profil, arama, sıralama, öneri sihirbazı, soru detayı ve ürün profilinde aşağı çekerek yenileme kullanılabilir. Mobil uygulama yerel yenileme kontrolünü, dokunmatik tarayıcı sayfanın en üstündeki aşağı çekme hareketini kullanır. Arama ve sıralamaya fotoğraf ve değerlendirme sayısı filtreleri, yeni fiyat ve etkileşim sıralamaları eklendi. Öneri sihirbazında ek fiyat, marka, puan ve fotoğraf filtreleri var. Akış ve detayda soru takibi açıkça gösterilir. |
| Otomatik taslak | Yeni soru taslağı, iki ürünün fotoğrafları ve formun açık adımıyla birlikte hesaba özel olarak cihazda saklanır. Daha önce giriş yapılmış cihazda bağlantı yokken **Taslağı aç** ile çalışmaya devam edilebilir. Sunucudan başarı yanıtı geldiğinde taslak temizlenir. Yanıt kaybolursa aynı gönderimin tekrarı tek soru oluşturur. |
| Mevcut ürün profili seçimi | Marka ve model yazarken en fazla üç mevcut profil önerilir. Bir profil seçildiğinde ürünün marka, model, kategori ve alt kategorisi doldurulur. Yeni ilan o ürünün mevcut oy, hedef fiyat ve galeri geçmişine eklenir. Bu eşleştirme profil seçilerek yapılan yeni yayınlarda uygulanır. |
| Küçük ekran ve form işlemleri | Kategoriler ve marka listeleri kaydırılabilir. Takip düğmesinin erişilebilir adı **Takibi bırak**, soru detayında bu ad görünür. Fiyat penceresi klavyeye göre boyutlanır. İlan sahibinin düzenleme ve silme işlemleri soru detayındadır. Marka ve model kısa liste, karar seçenekleri ve görsel erişilebilirlik etiketlerinde de birlikte kullanılır. |

### Giriş seçenekleri ve açık maddeler

| İstek | Durum |
| --- | --- |
| E-posta ve Google | E-posta girişi ve kaydı var. Google’ın ikonlu giriş akışı daha önce Android beta cihazında denendi. Yerel test sunucunda e-posta girişi kullanılır. |
| Apple | iOS için yerel Apple giriş düğmesi, sunucuda kimlik doğrulama ve silmede yetki iptali kodu var. İmzalı iOS paketi ve gerçek cihaz testi bekliyor. |
| Google Play | Google hesabıyla giriş, mevcut Google düğmesinden yapılır. Play Games ayrı bir oyun hizmetidir. [Android Play Games kimlik doğrulaması](https://developer.android.com/games/pgs/platform-authentication) |
| Facebook ve cep telefonu | Bu betada eklenmedi. Facebook için Meta uygulaması ve canlı erişim ayarları, telefon için SMS doğrulama hizmeti ve kötüye kullanım kontrolleri gerekir. [Meta Facebook Login](https://developers.facebook.com/docs/facebook-login/) · [Firebase telefon doğrulama](https://firebase.google.com/docs/auth/android/phone-auth) |
| Hesap takibi | Beta için soru ve arama takibi yeterli görüldü. Kişi takibi ertelendi. |

390 × 844 mobil tarayıcı önizlemesinde kayıt, tercih seçimi, profil ayarları, şifre formu, Lavanta paleti, animasyonu kapatma, alfabetik kategori seçimi, Islak Mendil özellik örneği, ilan düzenleme, takip etiketi ve altı fotoğraf yükleme denendi. Galeride 1,5 kat yakınlaştırma ve aşağı sürükleyerek kapatma doğrulandı. İki ürünlü soruda ikinci ürüne geçince özellikler değişti. 390 × 500 görünümde fiyat alanı ve kaydetme düğmesi ekran içinde kaldı.

Güncel önizlemede dokunmatik ekran emülasyonuyla Bot kategorisi arandı ve fotoğraflı soru iki adımda yayımlandı. Seçilen yedi fotoğraftan altısı kaydedildi. Adımlar arasında metin ve fotoğraflar korundu. Kapak fotoğrafı akışta yüklendi. Robot Süpürge için emiş gücü, haritalama ve hazne hacmi örnekleri Türkçe ve İngilizce kontrol edildi. Aşağı çekme Akış ve Profil ekranlarında sunucudan veri istedi. Yatay hareket yenilemeyi tetiklemedi.

Güncel tarayıcı denemesi ayrı bir yerel veritabanında çalıştı. Mevcut iPhone 15 profili farklı yazımla bulundu ve seçildi. Sunucu bağlantısı kesildikten sonra sayfa yeniden açıldı. Altı fotoğraf, soru ve açıklama cihazdan geri yüklendi. Bağlantı gelince çevrimdışı düzenlenen açıklama korundu. Sunucu ilk isteği kaydettikten sonra başarı yanıtı kesildi. Yeniden denemede bir soru oluştu ve iki ilan aynı iPhone 15 profilinde göründü. TypeScript kontrolü ve 33 sunucu testi geçti.

### Android yerel test paketi

**0.1.3**, 64 bit ARM cihazlar için ayrı bir uygulama kimliğiyle derlendi. Başlatıcıda **Alınır mı? Yerel Test** adıyla görünür ve önceki beta ile birlikte kurulabilir. Gradle derlemesi ve APK imza doğrulaması başarılı. Paket yerel test sunucusuna bağlanır. Telefon ve bilgisayar aynı ağdayken deneme hesabı açılabilir. Var olan ürün önerisini görmek için Soru sor ekranında **Studio ANC 2** yazılabilir. [Telefondan APK indir](http://172.20.10.5:8090/alinir-mi-yerel-test-0.1.3-arm64.apk) · [Tarayıcı önizlemesi](http://172.20.10.5:8090/)

Fiziksel telefonda kurulum, sistem klavyesi ile fiyat penceresi ve iki parmakla yakınlaştırma doğrulaması bekliyor. iOS dağıtımı için TestFlight paketi ayrıca hazırlanacak.

### 0.1.4 galeri, yenileme ve dar ekran düzeni

- 480 adlandırılmış alt kategorinin her biri için farklı bir ikon eşleştirmesi kontrol edildi. Örneğin cilt nemlendiricisi ve oda nemlendiricisi ayrı ikonlar kullanır.
- Tam ekran fotoğrafta iki parmakla yakınlaştırma ve uzaklaştırma, artı ve eksi düğmeleriyle birlikte çalışır. Yukarı sürükleme fotoğrafı yukarı, aşağı sürükleme aşağı taşır ve aynı yönde kapatır. Yakınlaştırılmış fotoğrafta sürükleme görüntünün içinde gezinir.
- Sayfanın başında aşağı çekme, görünen içeriği parmakla birlikte taşır. Yenileme tamamlandığında içerik yerine döner. Yatay fotoğraf hareketi yenilemeyi başlatmaz.
- Karşılaştırma ilanında **1. ürün** ve **2. ürün** seçicileri akışta ve soru detayında yer alır. Fotoğrafa veya diğer ürüne geçince ürün adı, fiyatı ve varsa özellikleri güncellenir.
- **Sözleşmeler ve destek** ve **Takibi bırak** başlıklarının 320 piksel genişlikte tam göründüğü kontrol edildi. Ortak düğme ve seçim etiketi, uzun yazıyı gerektiğinde yeni satıra alır.

Mobil tarayıcı testi, kaydırarak ürün değiştirmeyi, iki parmakla ve düğmelerle yakınlaştırmayı, fotoğrafın iki yönde hareket ederek kapanmasını ve akışın aşağı çekilip bir kez yenilenmesini kapsadı. Telefonun yerel jest uygulaması ayrıca fiziksel Android cihazda denenecek.

Android 0.1.4 paketi ARM64 için derlendi. APK imzası, 0.1.3 ile aynı imzalama sertifikasını kullandığı ve ağdan indirilen dosyanın yereldeki APK ile eşleştiği doğrulandı. TypeScript kontrolü, 33 sunucu testi ve tarayıcıdaki taslak, profil, kategori ve fotoğraf regresyon testleri geçti. [0.1.4 APK](http://172.20.10.5:8090/alinir-mi-yerel-test-0.1.4-arm64.apk)

### 0.1.5 kategori ikonları

480 alt kategori gözden geçirildi ve 309 eşleştirme düzenlendi. USB bellek, ağ anahtarı, tığ, ruj, bebek arabası ve robot süpürge gibi ürünlerde ürünü doğrudan çağrıştıran çizgiler kullanıldı. Cilt ve oda nemlendiricisinin ikonları ayrı. Seçicinin yanı sıra fotoğrafsız ürün kartları da aynı ikon tasarımını kullanıyor.

Kategorilerin tamamı için benzersiz ikon eşleştirmesi ve 26 örnek ürünün mobil tarayıcıda kategori seçicisinde doğru çizimle göründüğü doğrulandı. Fotoğrafsız robot süpürge kartı da kontrol edildi. TypeScript kontrolü, 33 sunucu testi ve tarayıcıdaki galeri ile yenileme regresyon testi geçti. Android paketi önceki test sürümünün imzasıyla uyumlu. Fiziksel telefon testi bekliyor. [0.1.5 APK](http://172.20.10.5:8090/alinir-mi-yerel-test-0.1.5-arm64.apk)

## Test ve performans

- 27 Kasım’da 31 sunucu testi ve TypeScript kontrolü geçti. Yeni testler altı fotoğraf sınırını, ilan sahipliğini, düzenleme ve silmeyi, şifre değişikliğinde oturumların yenilenmesini, profil bilgilerinin isteğe bağlı görünürlüğünü ve ürünün kapak fotoğrafı seçimini kapsadı. Otomatik Google ve Apple testlerinde test sağlayıcıları kullanıldı.
- Mobil tarayıcıda e-posta ile kayıt, kurtarma anahtarı, giriş, çıkış ve üye fotoğrafı daha önce denendi. Android telefondaki 0.1.2 denemesinde kullanıcı e-posta ile kayıt olduktan sonra önceki misafir sorusu **Sorularım** bölümünde kaldı. Aynı soru ve fotoğraf akışta kayıtlı profil adıyla göründü. Aynı cihazdaki eski katkıların hesaba taşınması beklenen davranış.
- Yerel üretim benzeri kurulum örnek ürün ve fotoğraf sunmadan açıldı. Beş belgeye iki dilde erişildi. Deneme sorusu ve fotoğrafı SQLite yedeğinden ayrı bir veritabanına geri alınıp tekrar açıldı. Canlı ortamda düzenli yedek ve geri yükleme denemesi ayrıca kurulacak.
- Mobil boyutlu tarayıcıda ilk kurulum, iki dil, kategori ve ürün araması, öneri sihirbazı, kısa liste, oy değiştirme, hedef fiyat bildirimi, fotoğraflı muadil, galeri, 30 günlük değerlendirme ve misafir verilerinin silinmesi denendi. Denemeler ayrı veritabanlarında çalıştı.
- Web, Android ve iOS uygulama paketleri dışa aktarıldı. İmzalı 0.1.2 Android kurulum ve iç test paketlerinin SHA-256 değerleri 27 Kasım’da kontrol edildi. Play üzerinden kurulum, iOS TestFlight dağıtımı ve fiziksel cihazdaki kare hızı, bellek ve pil ölçümü bekliyor.
- Akış, ekranda görünen kart ile iki yöndeki en yakın ikişer kartın içeriğini yükler. Arka planda düzenli yenileme durur. Sunucu sürüm bilgisinden verinin değişmediğini anlarsa yanıt gövdesini yeniden göndermez.
- Yerel ölçümde 506 örnek soruda tam yenileme 947.248 bayt, değişmeyen yenileme 0 bayt gövde aktardı. Aynı bilgisayarda her durum için 30 ardışık isteğin ortanca süresi sırasıyla 25,2 ms ve 0,7 ms oldu. Başlıklar bu boyutlara dahil değildir. İçerik değiştiğinde tam veri gönderiliyor. Sonraki kapasite çalışması sayfalama, yalnızca değişen kayıtları gönderme ve eşzamanlı kullanıcı yük testidir.

## Telefondaki kabul testi

Kullanıcının denemesi başarılıydı. Android cihazdan fotoğraflı ürün sorusu paylaşıldı. iPhone’dan **Alma** oyu ve hedef fiyat girildi. Android’de ürün profili açılınca ikisi de göründü. Bu sonuç yerel önizlemeye ait. İmzalı mağaza sürümünde aşağıdaki cihaz kontrolleri tekrarlanacak.

Bilgisayar ve telefon aynı Wi‑Fi ağına bağlıyken tarayıcıda bilgisayarın yerel ağ adresini 8081 portuyla aç. Android için SDK 58 uyumlu Expo Go da kullanılabilir. Fiziksel iPhone'da SDK 58 için uyumlu geliştirme paketi veya TestFlight dağıtımı gerekir. [Expo cihaz uyumluluğu](https://docs.expo.dev/troubleshooting/expo-go-version-mismatch/)

1. Yeni test profiliyle gizlilik sayfasını aç, dili değiştir ve koşulları kabul et.
2. Bir telefondan fotoğraflı soru paylaş. İkinci profilden oy ver, hedef fiyat gir ve muadil öner. İlk telefonda güncellemeyi gör.
3. Ekran klavyesi açıkken gönderme düğmesini, galeriden seçim ve iptali, uygulamayı arka plana alıp geri dönmeyi ve bağlantı kesildikten sonra tekrar denemeyi kontrol et.
4. Deneme içeriğini bildir, yazarı engelle, takip ve arama ekranlarını kontrol et, engeli kaldır. Yalnızca test için açılmış profili sil ve eski oturumdan erişimin kapandığını doğrula.
5. Android 0.1.2’de çıkış yapıp **Google ile devam et** seçeneğini aç. Test listesine eklenen Google hesabıyla ilerle. Google’dan dönen sayfadaki tek kullanımlık kodu uygulamaya gir. İlk kayıttan sonra çıkış yapıp aynı Google hesabıyla yeniden giriş yap. Bu adresle önceden şifreli hesap açılmışsa mevcut hesabın girişi şifreyle yapılır ve Google ile yeni kayıt, ayrı bir beta hesabıyla denenir.

6. Sonucu cihaz modeli, işletim sistemi sürümü ve uygulama sürümüyle kaydet. Mağazaya gidecek imzalı sürümle aynı senaryoları tekrarla.

## Türkiye ve global yayın sırası

1. **Yayıncı ve hedef kitle.** Gerçek kişi veya şirket unvanını, adresini, destek ve veri sorumlusu iletişimini, hedef yaşı ve ilk açılacak ülkeleri belirle. `ALINIR_OPERATOR`, `ALINIR_ADDRESS` ve `ALINIR_CONTACT` adres sayfalarında görünür. Türkiye için VERBİS kapsamını, varsa istisnayı ve yurt dışına veri aktarımı koşullarını gerçek faaliyetle birlikte değerlendir. AB'deki kişilere hizmet sunulacaksa GDPR kapsamını ayrıca değerlendir. [KVKK aydınlatma rehberi](https://www.kvkk.gov.tr/SharedFolderServer/CMSFiles/bff28bcd-c557-4f81-a577-0db565b2687e.PDF) · [Avrupa Komisyonu GDPR kapsamı](https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/application-gdpr_en)
2. **Gerçek veri akışı.** Sunucu ve yedek sağlayıcısını, ülkeleri, erişim yetkilerini, giriş ve moderasyon kayıtlarının sürelerini, imha ve geri yükleme prosedürünü belirle. Türkiye'deki amaç ve hukuki sebepleri, isteğe bağlı profil alanlarını, başvuru kanallarını ve aktarım mekanizmasını bunlarla eşleştir. Bir hukukçuyla TR/EN metinlerini kesinleştir. Test sürümü açıklamasını güncelle, yeni sürüm numarası ver ve önceki metni arşivle. [KVKK aydınlatma tebliği](https://www.kvkk.gov.tr/Icerik/4132/aydinlatma-yukumlulugunun-yerine-getirilmesinde-uyulacak-usul-ve-esaslar-hakkinda-teblig)
3. **Üretim altyapısı.** Kalıcı HTTPS alan adı, ayrı üretim veritabanı, yedekten geri yükleme denemesi, erişim kısıtları, hata takibi ve oturum/fotoğraf yükleme sınırları kur. `NODE_ENV=production` ve doğru `EXPO_PUBLIC_API_URL` ile örnek içeriksiz kurulum dene. Mağaza bağlantıları kalıcı olarak `/legal/privacy`, `/legal/deletion` ve `/legal/support` sayfalarına ulaşmalı.
4. **Destek ve moderasyon.** Sorumlu ve yedek kişiyi belirle, gelen taleplerin düzenli incelenmesini, acil güvenlik şikâyetlerini, çocuk güvenliği bildirimlerini, telif taleplerini ve itirazları işlet. Mevcut otomatik filtre sınırlı sayıda parola veya kurtarma anahtarı isteme kalıbını yakalar. Fotoğraf ve serbest metin inceleme kapasitesini gerçekçi hacimle dene. Sosyal uygulama sınıflandırmasına göre çocuk güvenliği standartlarını, temas kişisini ve mağaza bildirimlerini tamamla. [Apple kullanıcı içeriği kuralları, bölüm 1.2](https://developer.apple.com/app-store/review/guidelines/) · [Google Play kullanıcı içeriği politikası](https://support.google.com/googleplay/android-developer/answer/9876937) · [Google Play çocuk güvenliği](https://support.google.com/googleplay/android-developer/answer/14747720)
5. **Mağaza hazırlığı.** Geliştirici hesaplarını doğrula. Uygulama kimlikleri, imzalama, sürüm numaraları, TR/EN açıklama, ekran görüntüleri, yaş derecelendirmesi, inceleme hesabı ve inceleme notlarını hazırla. Apple App Privacy ve Google Data safety beyanlarını son uygulama, sunucu ve dahil edilen SDK'larla karşılaştır. Google girişi iOS'ta etkinleştirilecekse Apple'ın 4.8 kuralındaki eşdeğer giriş seçeneğini veya uygulanabilir istisnayı doğrula. [Apple inceleme kuralları](https://developer.apple.com/app-store/review/guidelines/) · [Apple gizlilik beyanları](https://developer.apple.com/app-store/app-privacy-details/) · [Google Play silme şartları](https://support.google.com/googleplay/android-developer/answer/13327111)
6. **Dağıtım.** Android'de iç test, iOS'ta TestFlight ile başlayıp geri bildirimleri topla. 13 Kasım 2023 sonrasında açılan kişisel Play geliştirici hesaplarında üretim erişimine başvurmak için en az 12 testçinin kesintisiz 14 gün kapalı teste katılmış olması gerekiyor. Hesap türüne göre Play Console'daki adımları izle. Önce Türkiye'de kademeli dağıtım yapıp giriş, görsel yükleme, şikâyet ve çökme oranlarını izle. Sonraki ülkeleri ilgili dil, destek ve gizlilik süreçleri hazır olduğunda aç. [Google Play kapalı test şartları](https://support.google.com/googleplay/android-developer/answer/14151465)

## Başvuruları işletecek kişi için

Sunucu makinesinde `node scripts/review.mjs <veritabanı-yolu> list` ile açık talepleri listele. `show <başvuru-numarası>` ile yetkili inceleme yap. Kayıtlar iletişim bilgisi içerebilir. İnceleme çıktısını yalnızca ilgili destek ekibiyle paylaş.

- Şikâyette içerik ve bağlamı incele. Hesabı kısıtlamak için `suspend`, bildirimi kapatmak için `dismiss`, kısıtı kaldırmak için `restore` işlemini bildirim numarasıyla kullan.
- Destek talebinde kullanıcıya yanıt verip `resolve` ile kapat. Web silme talebinde hesap sahibini bağımsız olarak doğrula. Doğrulamadan sonra `fulfil-deletion <başvuru-numarası> ownership-verified` işlemi etkin kayıtlardaki silmeyi uygular. Başvuru numarasını bilmek sahiplik kanıtı değildir.
- Kamuya açık incelemede boşta kalan talepleri, yanıt sürelerini, sonuçları ve itirazları takip edecek bir görevli gerekir. Şu an başvurular yerel kuyruğa yazılır.

## Beta kapsamı

**İlan paylaşımı ve hızlı soru.** Tek ürün formu tek ekranda tamamlanır. Kullanıcı başlık yazmadığında ürün adından başlık oluşur. Yardım ekranı ürün, fiyat ve alma gerekçesini ayrı gösterir. Tek ürün oylamasında isteğe bağlı kısa gerekçe mevcut oyla ve fiyat turuyla birlikte saklanır. Akışta ve soru detayında HTTPS ilan bağlantısı paylaşılabilir. Tarayıcıda girişten sonra aynı soru açılır. Sosyal önizlemede genel başlık görünür. Tarayıcıda kopyalama, giriş sonrası açılış, tek ekran yayını, oy gerekçesi ve hedef fiyat doğrulandı. 51 backend testi geçti. Railway dağıtım öncesi yedeği doğrulandı. Telefon paylaşım menüsü ve uygulamada açma için cihaz testi açık.

**Topluluk katılımı.** Akışta **Kararsızlara yardım et** ve **Haftanın yanıtları** kısayolları var. Yardım turu ilgi alanlarını öne alır, en fazla üç soru gösterir ve mevcut oy, hedef fiyat ve yorum akışlarını kullanır. Satın alma kararı yayımlandığında takip edenlere, oy verenlere ve yorum yazanlara zil menüsünde bildirim gelir. Karar güncellenirse önceki bildirim yerini yeni sonuca bırakır.

Kategori rozeti, o kategoride en az üç yanıtın toplamda en az üç farklı kişiden faydalı tepki almasıyla görünür. Kullandığın modellerle eşleşen sorular yardım ekranından açılabilir. Haftanın yanıtlarında son yedi gün içinde yayımlanan, en az iki farklı kişiden faydalı tepki alan en fazla üç yanıt görünür. Yanıt sahibinin aynı listede bir yanıtı gösterilir.

49 backend testi, TypeScript kontrolü ve web derlemesi geçti. Yerel önizlemede oy, hedef fiyat, yorum, rozet, ürün eşleşmesi ve karar bildirimi doğrulandı. Railway dağıtımından önce canlı SQLite yedeğinin bütünlüğü kontrol edildi. Güncel cihaz paketiyle fiziksel test açık.

İlk beta ürün sorma, oy, hedef fiyat, muadil, çevrimdışı taslak, mağaza ve görülme tarihi, topluluk fiyat onayı ve paylaşmadan önce fotoğraf düzenleme akışlarını içeriyor. Uygulama içi bildirimler çalışıyor. Android 0.1.9 test APK’sında iki telefon bildirimi de ulaştı ve hedef fiyat bildirimi doğru soruyu açtı. İmzalı mağaza paketiyle kontroller ayrı yürütülecek.
