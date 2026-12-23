# Alınır mı? · Google Play hazırlığı

İlk dağıtım Türkiye’de 18+ Android betası olarak planlanıyor. 1 Aralık 2026’daki son kontrolde Play Console kimlik doğrulaması için **İşlem gerekli** gösterdi ve hesap sahibinden resmî belge istedi. Telefon doğrulaması bu adıma bağlı. **Uygulama oluştur** kapalı. İç test e-posta listesi uygulama oluşturulunca kanala bağlanacak.

## Türkçe mağaza girişi

**Uygulama adı**

Alınır mı?

**Kısa açıklama**

Ürün almadan önce topluluğa sor, oyları ve hedef fiyatları gör

**Tam açıklama**

Aklındaki ürün bu fiyata alınır mı? Ürünün adını, fiyatını ve ne için kullanacağını paylaş. İstersen fotoğraf ekle, topluluktan oy ve yorum al.

- **Bir fiyat belirle.** Bir ürüne Alma oyu verirken hangi fiyata alacağını belirt. Ürün profilinde topluluğun hedef fiyatlarını gör.
- **Muadilleri incele.** Önerilen benzer ürünlere göz at. Ürün profillerinde fotoğrafları, değerlendirmeleri ve özellik puanlarını incele.
- **Bütçene göre ara.** Bir kategori, bütçe ve istediğin özellikleri seç. Toplulukta ölçütlerine uyan ürünlerin profillerini aç.
- **Deneyimini paylaş.** Kullandığın ürünü değerlendir. Başka birinin alışveriş sorusuna yorumla veya bir muadil önererek yanıt ver.

## İngilizce mağaza girişi

**App name**

Alınır mı?

**Short description**

Ask before you buy and see community votes and target prices

**Full description**

Is that product worth buying at this price? Share what you’re considering, the price and how you’ll use it. Add a photo if you like, then get votes and comments from the community.

- **Set a target price.** When you vote against buying, share the price you’d pay. See the community’s target prices on the product page.
- **Explore alternatives.** Browse similar products suggested by the community. Check photos, reviews and feature ratings on product pages.
- **Search within your budget.** Choose a category, budget and the features you want. Open the product pages for matches from the community.
- **Share your experience.** Rate a product you’ve used. Reply to shopping questions with a comment or an alternative you would consider.

## Mağaza görselleri

- [Mağaza simgesi](play-store-icon.png) mevcut marka simgesinden 512 × 512 piksel, 32 bit PNG olarak hazırlandı. Alternatif metin olarak “Alınır mı? uygulama simgesi” kullanılabilir.
- Telefon ekran görüntülerini imzalı Android sürümünden şu sırayla al. Akışta fotoğraflı soru, ürün profilinde oy ve hedef fiyat, muadil önerisi, bütçe sihirbazı sonucu. Deneme içeriğinde gerçek kullanıcı bilgileri bulunmasın.
- [Tanıtım görseli](play-store-feature-graphic.png) mevcut marka simgesi ve renkleriyle 1024 × 500 piksel, 24 bit PNG olarak hazırlandı. [Google Play görsel ölçüleri](https://support.google.com/googleplay/android-developer/answer/9866151?hl=tr)

## Mağaza ve inceleme formu taslağı

| Konsoldaki alan | Hazırlanan bilgi |
| --- | --- |
| Tür, dil, kategori | Uygulama, varsayılan Türkçe, İngilizce çeviri. İlk kategori önerisi **Alışveriş**. |
| Hedef kitle | İlk Türkiye betası 18+. Hedef yaş seçimi ile içerik derecelendirmesi ayrı alanlardır. |
| Reklam | 0.1.2’de reklam yerleşimi veya reklam SDK’sı bulunmuyor. Yüklenen sürümün davranışıyla karşılaştır. |
| İnceleme erişimi | Akış ve topluluk işlemleri hesap gerektiriyor. Ayrı bir e-posta ve şifreli inceleme hesabı ile Türkçe ve İngilizce erişim adımları hazırla. Hesap bilgilerini yalnızca Play Console’un **Uygulama erişimi** alanına gir. |
| İçerik derecelendirmesi | Kullanıcıların paylaştığı soru, fotoğraf ve yorumlar ile kullanıcı etkileşimi mevcut. Gerçek anketi bu işlevlere göre yanıtla. |
| Veri Güvenliği | Hesap e-postası, profil adı, kullanıcı kimliği, isteğe bağlı profil bilgileri, topluluk içeriği ve fotoğraflar, oy ve takip gibi uygulama etkileşimleri, destek talepleri. Son beyan için Google ile giriş, barındırma, sunucu günlükleri, aktarım ve kullanılan SDK’ların davranışını doğrula. |
| Gizlilik ve silme | HTTPS gizlilik ve hesap silme sayfaları açılıyor. Yayıncı bilgileri ve saklama süreleri son metinlere eklenince bağlantıları forma gir. Uygulama içi yol **Profil → Hesap ayarları → Hesabımı sil**. |

[Google Play uygulama içeriği rehberi](https://support.google.com/googleplay/android-developer/answer/9859455?hl=tr) · [Veri Güvenliği rehberi](https://support.google.com/googleplay/android-developer/answer/10787469?hl=tr)

**Android çökme raporları için beyan taslağı.** Crashlytics bulunan mağaza paketinde çökme günlüklerini, tanılama bilgilerini ve kurulum kimliklerini son forma dahil et. Çökme raporu gönderimi varsayılan olarak kapalı ve cihazda isteğe bağlıdır. FCM ve Firebase Installations tarafından kullanılan kurulum kimliklerini ve Firebase Sessions davranışını son pakete göre ayrıca doğrula. SDK’ya uygulama hesabının kimliği veya içerik alanları özel anahtar olarak eklenmez. [Firebase Android veri beyanı](https://firebase.google.com/docs/android/play-data-disclosure#crashlytics)

## İlk Android iç testi

**Güncel iç test paketi 0.1.10.** [İmzalı Android App Bundle](alinir-mi-0.1.10-play-internal-arm64.aab) `com.alinirmi.app`, sürüm kodu `11`. Mevcut Play yükleme sertifikası, `bundletool` doğrulaması, 21 ARM64 kütüphanenin ELF hizalaması ve paketten üretilen APK’nın 16 KB ZIP hizalaması kontrol edildi. Paket HTTPS beta sunucusuna bağlanır ve isteğe bağlı Crashlytics raporlamasını içerir. Çökme testi düğmesi test APK’sında bulunur. Mağaza paketinin cihaz testi hesap doğrulaması sonrasına kaldı.

AAB SHA-256 `e2ee50011e1ef7ca48f41deebda901eb4ebc0d52af53e792859b581831859e6f`

**24 Kasım 2026 cihaz denemesi.** İlk APK fiziksel Android telefona kuruldu ve mobil veriyle fotoğraflı soru gönderildi. Telefon testinde akışta fotoğrafın görünmediği, sekmelerde ve detay sayfalarında üstte boşluk oluştuğu görüldü. Android’de kapalı arama ve sıralama ekranlarının yenileme alanları yer tutuyordu. Gizleme dış kapsayıcıya taşındı. Akış görseli kartın fotoğraf alanına sabitlendi ve topluluk fotoğrafları tam kadraj gösteriliyor.

[Alınır mı? Test 0.1.1 APK’sı](alinir-mi-test-0.1.1-arm64.apk) Android 7 veya üzeri 64 bit ARM cihazlar için hazır. Paket `com.alinirmi.app.preview` kimliğini ve önceki test sürümüyle aynı anahtarı kullanıyor. İmza, 16 KB ZIP hizalaması ve pakete gömülü Railway HTTPS adresi doğrulandı. İki mobil tarayıcı boyutunda görsel yükleme, sekme yerleşimi, soru detayı, ürün profili, arama ve taslak koruma geçti. Kullanıcı 0.1.1’i fiziksel Android cihazında denedi. Fotoğrafın akışta göründüğünü ve diğer menülerin düzgün açıldığını doğruladı.

APK SHA-256 `72b958aef1ddcfea94af006a9eb813bbf202cfdccf4bdf42c7179368ee7a3341`

**Google Play iç test paketi.** [İmzalı Android App Bundle](alinir-mi-0.1.1-play-internal-arm64.aab) `com.alinirmi.app`, sürüm `0.1.1`, sürüm kodu `2`. İlk iç testin 64 bit ARM paketi Railway deneme sunucusuna bağlı. Paket ayrı Google Play yükleme anahtarıyla imzalandı. İmza, `bundletool` doğrulaması, 16 KB hizalaması ve AAB’den oluşturulan APK’nın uygulama adı ile paket kimliği kontrol edildi. Play Console hesabı doğrulanınca dosya iç test sürümüne yüklenebilir. [Android uygulama imzalama](https://developer.android.com/studio/publish/app-signing)

AAB SHA-256 `e9c7cb78d71e046f87ec04f2444d0d91a3ae09442472b1c2bf287ce51afdc963`

**0.1.2 hesap güncellemesi.** [Android test APK’sı](alinir-mi-test-0.1.2-arm64.apk) ve [önceki Google Play iç test AAB’si](alinir-mi-0.1.2-play-internal-arm64.aab) sürüm kodu `3` ile arşivde. APK önceki test sürümünün anahtarıyla, AAB ayrı yükleme anahtarıyla imzalandı. Railway’de e-posta ve şifreyle kayıt ve giriş çalışıyor. Üyelik olmadan akış, oy, paylaşım ve sunucudaki fotoğraflar erişilebilir değil. Sözleşme, destek ve hesap silme sayfaları girişten önce erişilebilir. Önceki misafir katkıları aynı cihazdan giriş ya da kayıt yapılınca hesaba taşınır. Kullanıcı 27 Kasım’da fiziksel Android cihazda Google hesabıyla giriş yaptı. Tarayıcının verdiği kodu uygulamaya girince profilinde seçtiği hesap göründü. Çıkış sonrası aynı Google hesabıyla yeniden giriş testi bekliyor.

Kullanıcının fiziksel Android denemesinde e-posta ile kayıt, fotoğrafın akışta görünmesi ve önceki misafir sorusunun **Sorularım** bölümünde korunması doğrulandı. 27 Kasım’da iki paketin SHA-256 değeri kontrol edildi.

- 0.1.2 APK SHA-256 `a8bdcd5ee8f317041550310c38e106138796863d97ad3eb9e5851ad2df16a7f4`
- 0.1.2 AAB SHA-256 `fb278b6322f1076f950b0316a56fddc82dbd8a8b947d22d465bc87cbd40636cf`

Bir cihazda **A**, diğerinde **B** test hesabını kullan. İmzalı sürümü, örneklerden ayrı test veritabanıyla dene.

| Senaryo | Başarı ölçütü |
| --- | --- |
| A fotoğraflı bir soru paylaşır. B ürünü arayıp **Alma** oyu ve hedef fiyat girer. | A, ürün profilinde oy ve hedef fiyatı görür. B fiyatı düzenlediğinde ürün profili güncellenir. |
| B fotoğraflı muadil önerir. A muadilin ürün profilini açar. | Muadil, fotoğrafı ve doğru kategoriyle görünür. Geri dönüşte ilk ürün açılır. |
| A kategori, bütçe ve özellikleri seçip **Bütçeme göre bul** bölümünde arar. | Uyan ürüne dokununca ürün profili açılır. Eşleşme yoksa filtreler düzenlenebilir. |
| A fotoğrafı seçer, bağlantıyı keser ve gönderir. Bağlantı gelince tekrar dener. | Hata anlaşılır biçimde gösterilir. Başarılı deneme sonunda tek soru oluşur. |
| A deneme içeriğini bildirir, yazarı engeller ve sonrasında engeli kaldırır. | Bildirim destek kuyruğuna düşer. Engellenen içerik kaybolur, engel kaldırılınca görünür. |
| B **Profil → Hesap ayarları → Hesabımı sil** akışını dener. | Oturumu kapanır. Silinen katkılar A’nın oturumunda görünmez. |
| B çıkış yaptıktan sonra **Google ile devam et** seçeneğini test hesabıyla kullanır. | Tarayıcıdaki tek kullanımlık kod uygulamada çalışır. Çıkıp yeniden giriş yapınca aynı profil açılır. |

Her hatada cihaz modeli, Android sürümü, uygulama sürümü, izlenen adımlar, beklenen sonuç ve gerçekleşen sonucu kaydet. Kapalı test planında en az 12 Android kullanıcısının 14 gün kesintisiz kayıtlı kalmasını sağla. [Google Play kapalı test şartları](https://support.google.com/googleplay/android-developer/answer/14151465?hl=tr)

## Konsol açıldığında

1. Hesap sahibi kalan belge adımını, ardından konsolun istediği Android cihaz ve telefon numarası doğrulamalarını tamamlar. Uygulama kaydını **Alınır mı?** adıyla ve varsayılan dili Türkçe seçerek oluştur.
2. Hesap sahibinin onayıyla ilk beta için Play Console’a girişte kullandığı e-postayı **Mağaza ayarları → Kişi ayrıntıları** bölümünde destek e-postası olarak gir. Aynı adresi uygulamanın destek sayfasında kullan. Canlı HTTPS adresi, gizlilik ve silme sayfaları hazır olunca mağaza alanlarına ekle. Yaş doğrulama kapsamı için [yayın hazırlık raporundaki](../../YAYIN-HAZIRLIK.md) adımı tamamla.
3. [İmzalı 0.1.10 Android App Bundle](alinir-mi-0.1.10-play-internal-arm64.aab) dosyasını iç test kanalına yükle. **Alınır mı? Android iç test** listesini kaydet ve kanala bağla. Uygulama içeriği formlarını yüklenen sürümdeki davranış ve veri akışına göre doldur.

## İlk internet ortamı

Railway deneme hesabında HTTPS sunucusu çalışıyor. Bu adres sunucu ve belge sayfalarını sunuyor. Android uygulaması ayrıca imzalanıp dağıtılacak. Deneme kredisi bittiğinde servis durabilir. Railway Free planda aylık 1 ABD doları kullanım hakkı ve boşta uyuyan servis bulunur. Devamlı çalışan servis için Hobby aylık en az 5 ABD dolarıdır. Kota üstü kullanım ayrıca ücretlenir. [Railway ücretsiz plan ve deneme süresi](https://docs.railway.com/pricing/free-plan) · [Railway fiyatlandırma](https://docs.railway.com/pricing/plans)

- [Sunucu sağlık adresi](https://energetic-encouragement-production-0cb39c9e.up.railway.app/health)
- [Gizlilik ve KVKK taslağı](https://energetic-encouragement-production-0cb39c9e.up.railway.app/legal/privacy)
- [Hesap silme taslağı](https://energetic-encouragement-production-0cb39c9e.up.railway.app/legal/deletion)
- [Destek ve hak talepleri taslağı](https://energetic-encouragement-production-0cb39c9e.up.railway.app/legal/support)

Servis `node server/index.mjs` ile çalışıyor. Railway’e gönderilen ayrı klasörde yalnızca `server`, `shared` ve npm dosyaları var. Sunucu paketinin çalışma zamanı bağımlılıkları `google-auth-library` ve `sharp`. Dağıtım klasörüne yerel veritabanı ve `.env` dosyaları kopyalanmadı. [Railway yerel dağıtım](https://docs.railway.com/cli/up)

500 MB kalıcı disk `/data` konumunda. `ALINIR_DB_PATH=/data/alinir-mi.sqlite`, `NODE_ENV=production` ve `PORT=4311`. HTTPS üzerinden iki geçici oturumla fotoğraflı soru, Alma oyu ve 950 TL hedef fiyat denendi. Sunucu yeniden başlatıldıktan sonra soru, fotoğraf, oy ve hedef fiyat doğrulandı. Geçici hesaplar ve içerik test sonunda silindi. [Railway kalıcı disk](https://docs.railway.com/volumes)

Deneme servisi Railway’in varsayılan Virginia, ABD bölgesinde kuruldu. Gerçek beta verileri için barındırma bölgesi, yedek politikası, veri aktarımı ve yaş doğrulama kapsamını [yayın raporundaki adımlarla](../../YAYIN-HAZIRLIK.md) kesinleştir. Yayıncı ve destek bilgileri tamamlanınca belge taslaklarını güncelle. Test için imzalanacak Android sürümünde `EXPO_PUBLIC_API_URL` doğrulanan HTTPS adresini kullanır.
