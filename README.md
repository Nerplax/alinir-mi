# Alınır mı?

**Alınır mı?**, kullanıcıların bir ürünü satın almadan önce ürün adı, fiyatı ve kullanım amacını paylaşarak topluluktan **Al / Alma** oyları, ikili ürün karşılaştırmaları, hedef fiyat önerileri, muadil tavsiyeleri ve gerçek kullanıcı deneyimleri alabildiği çok platformlu (iOS, Android ve Web) bir topluluk uygulamasıdır.

## Öne Çıkan Özellikler

- **Al / Alma Oylaması ve İkili Karşılaştırma:** Tek ürün için oy + hedef fiyat + gerekçe paylaşımı veya iki ürün arasında yan yana karşılaştırma anketi.
- **Yorumlar, Muadil Önerileri ve 1 Ay Sonrası Değerlendirmesi:** Ürün sahiplerinden gerçek deneyim notları, alternatif (muadil) ürün önerileri ve satın alma sonrası 30 günlük geri bildirim.
- **Akıllı Arama, Sıralama ve Öneri Sihirbazı:** Kategori, alt kategori, bütçe, özellik ve puan kriterlerine göre ürün keşfi ve kısa liste (shortlist) karşılaştırması.
- **Kullanıcı Adı (`@kullanıcı_adı`) ve 2 Katmanlı Rozet Sistemi:** Kategori uzmanlığı kademeleri (Bronz / Gümüş / Altın) ve 5 topluluk güven rozeti (*Gerçek Deneyimci*, *Muadil Avcısı*, *Fiyat Dedektifi*, *Kararsız Dostu*, *Erken Katılımcı*).
- **Moderasyon, Güvenlik ve Erişilebilirlik:** Otomatik küfür/spam filtresi, şikâyet ve engelleme akışı, açık/koyu tema ile 5 renk paleti ve Türkçe/İngilizce (TR/EN) dil desteği.

## Teknoloji Yığını

- **İstemci (Mobil & Web):** React Native (`0.88`), Expo (`SDK 58`), TypeScript, `react-native-web`, `lucide-react-native`
- **Sunucu & Veri Katmanı:** Node.js (`>= 24.15`), yerleşik SQLite (`node:sqlite` + FTS5 tam metin arama), S3 uyumlu medya/yedekleme adaptörü
- **Test & Doğrulama:** `tsc --noEmit`, TR/EN i18n tutarlılık denetleyicisi (`check-i18n.mjs`) ve 92 uçtan uca sunucu/istemci testi (`npm run check`)

## Çalıştırma (Yerel)

Node.js 24.15 veya üzeri ve npm ile proje klasöründe:

```sh
npm ci
npm start
```

Doğrudan tarayıcıda (web) denemek için:

```sh
npm run preview
```

Web için statik Vercel derlemesi oluşturmak için:

```sh
npm run build:web:demo
```

Telefonu bilgisayarla aynı ağa bağla. Telefonda tarayıcı denemesi için bilgisayarın yerel ağ adresini 8081 portuyla aç. Android’de SDK 58 uyumlu Expo Go ile Expo karekodunu okutabilirsin. Fiziksel iPhone’da SDK 58 için uyumlu geliştirme paketi veya TestFlight gerekir. [Expo cihaz uyumluluğu](https://docs.expo.dev/troubleshooting/expo-go-version-mismatch/) Bilgisayarda mobil arayüzü denemek için [yerel önizlemeyi](http://localhost:8081) açabilirsin. Önizlemeyi doğrudan tarayıcıda başlatmak için `npm run preview` komutunu kullan.

Soru, oy ve yanıtları iki cihaz arasında denemek için ikisinde de aynı karekodu kullan ve ayrı test hesaplarıyla giriş yap. Bilgisayarda ikinci oturumu gizli pencerede açabilirsin. Sunucu uygulamayla birlikte çalışır ve verileri bilgisayarda `.data/alinir-mi.sqlite` dosyasına kaydeder. Akışa erişim için hesap gerekir. Önceki misafir paylaşımların, aynı cihazda giriş yaptığında veya hesap açtığında hesabına taşınır. Başka cihazdan aynı hesapla giriş yapınca sorularına, oylarına ve takiplerine erişebilirsin. Kayıtta gösterilen kurtarma anahtarını sakla. **Şifremi unuttum** ekranından anahtarı kullanarak şifreni yenileyebilirsin.

## Uygulama kodunun yeri

| Değişiklik | Dosya veya klasör |
| --- | --- |
| Alt menü, ekran başlıkları ve geri gitme | `src/shell/routes.ts`, `src/shell/useAppNavigation.ts` |
| Akış, kart görünümü ve hızlı liste | `src/features/feed/` |
| Soru formu, soru detayı, yorumlar ve oylama | `src/features/questions/` |
| Profil, profil düzenleme ve ilan kartları | `src/features/profile/`, `src/features/questions/QuestionSummary.tsx` |
| Ayarlar, giriş ve hesap işlemleri | `src/features/account/` |
| Bildirimler ve topluluk katkısı | `src/features/activity/` |
| Arama, sıralama, kategori seçimi ve öneri bulma | `src/features/discovery/` |
| Ürün profili, fiyat takibi ve karşılaştırma | `src/features/products/` |
| Ortak düğmeler, sekmeler ve fotoğraf bileşenleri | `src/components/` |
| Renkler, yazı tipi ve ürün ikonları | `src/design/` |
| İngilizce arayüz metinleri ve biçimlendirme | `src/i18n/` |
| API bağlantısı, oturum ve medya erişimi | `src/services/` |
| Ortak veri modeli ve sunucu | `shared/`, `server/` |

Bir ekranda değişiklik yaparken ilgili özellik klasöründen başla. Birden fazla ekranın kullandığı öğeleri `src/components/` altında düzenle. Yeni Türkçe arayüz metinlerine `src/i18n/messages-en.ts` içinde İngilizce karşılık ekle. Değişiklikleri `npm run typecheck` ve `npm test` ile kontrol et.

## Önizleme ve yayın verileri

`npm start` örnek katalogla yerel önizlemeyi açar. `npm run server` varsayılan olarak gerçek paylaşımlar için ayrı bir `.data/alinir-mi-live.sqlite` oluşturur. Üretim ortamında `NODE_ENV=production` kullanılır. Bu modda demo ürünleri eklenmez ve demo fotoğrafları sunulmaz. Gerçek ürün verilerini saklayan dosyayı kalıcı bir diskte tut ve yedekle. Sorulara, yorumlara ve muadillere yüklenen fotoğraflar aynı veritabanında tutulur.

## İlan bağlantıları

Akış ve soru detayındaki **İlanı paylaş**, aynı sunucudaki `/q/<ilan-kimliği>` bağlantısını verir. Alıcı bağlantıyı mobil uygulamada veya tarayıcıda açabilir. Soru içeriği, fotoğraflar ve oy işlemleri için hesap ve güncel koşullar gerekir. Sosyal önizleme genel bir başlık gösterir.

Tarayıcı seçeneği için `node node_modules/expo/bin/cli export --platform web --output-dir public-web` komutuyla web çıktısını oluştur. Railway sunucu paketine `public-web/index.html`, `public-web/_expo`, `public-web/assets` ve `public-web/favicon.ico` dosyalarını dahil et. Mobilde **Uygulamada aç** bağlantısı `alinirmi` şemasını içeren yeni cihaz paketiyle çalışır.

## Google ile giriş

Google Cloud Console'da bir **Web application** OAuth istemcisi oluştur. Masaüstü yerel denemesi için yetkili yönlendirme adresine `http://localhost:4311/auth/google/callback` ekle. Fiziksel telefondan Google ile giriş için cihazdan erişilen HTTPS sunucu adresini aynı yolla kaydet. Test modundaki bir projede kullanacağın Google hesaplarını test kullanıcılarına ekle.

Proje klasöründe `.env.local` oluştur ve aşağıdaki değerleri kendi istemcinle doldur. Sunucuyu yeniden başlat. İstemci sırrı yalnızca sunucu sürecinde kullanılır. İnternete açılan bir kurulumda uygulamanın `EXPO_PUBLIC_API_URL` değeri HTTPS API adresini göstermelidir.

```dotenv
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=http://localhost:4311/auth/google/callback
```

Railway denemesinde OAuth istemcisinin yönlendirme adresi `https://energetic-encouragement-production-0cb39c9e.up.railway.app/auth/google/callback` olmalı. Üç ayarı Railway servisinin **Variables** bölümüne gir. Google doğrulama isterse, yayında kullanılacak alanın sahipliğini Google Cloud’da doğrula. Google onayından sonra tarayıcının gösterdiği tek kullanımlık kodu uygulamaya gir. Aynı e-posta ile önceden hesap açtıysan ilk kullandığın yöntemle giriş yap. Google seçeneği yapılandırıldıktan sonra Android ve web’de görünür. iOS’ta Google seçeneği, Apple ile giriş de kullanılabildiğinde görünür. [Google kurulum belgesi](https://developers.google.com/identity/openid-connect/openid-connect) · [Google alan doğrulama kuralları](https://developers.google.com/identity/protocols/oauth2/production-readiness/policy-compliance) · [Apple inceleme kuralları](https://developer.apple.com/app-store/review/guidelines/#login-services)

## iPhone’da Apple ile giriş

Apple Developer hesabında `com.alinirmi.app` App ID’si için **Sign in with Apple** özelliğini aç. App ID’ye bağlı bir Sign in with Apple anahtarı oluştur. `app.json` iOS yetkisini içeriyor. App ID ve imzalama yetkileri hazır olduğunda imzalı geliştirme veya TestFlight paketi üret. [Apple App ID ayarları](https://developer.apple.com/help/account/identifiers/enable-app-capabilities/#enable-sign-in-with-apple) · [Expo Apple Authentication](https://docs.expo.dev/versions/latest/sdk/apple-authentication/)

Apple ayarlarını sunucunun ortam değişkenlerinde sakla. Şifreleme anahtarı, rastgele üretilmiş 32 baytın Base64 gösterimidir. Sunucu ve yedek geri yükleme sırasında aynı anahtarı kullan.

```dotenv
APPLE_CLIENT_ID=com.alinirmi.app
APPLE_TEAM_ID=
APPLE_KEY_ID=
APPLE_PRIVATE_KEY=
APPLE_TOKEN_ENCRYPTION_KEY=
```

İmzalı iPhone uygulamasında Apple ile kayıt olmayı, e-posta adresini gizleyerek kaydı, çıkıştan sonra aynı profile dönmeyi ve test hesabını silmeyi doğrula. Hesap silinince sunucu Apple yetkisini kaldırmayı dener. Apple geçici olarak erişilemezse şifreli kayıt sunucuda bekler ve yeniden denenir. Expo Go ve web önizlemesinde bu yerel giriş seçeneği görünmez. [Apple hesap silme ve yetki kaldırma](https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple)


## Telefon bildirimleri

Üst çubukta aramanın yanındaki zil, takipleri ve **Telefon bildirimleri** ayarlarını açar. Hedef fiyat ve yeni yorum ayrı ayrı açılır. Uyarılar bu cihazdaki oturuma bağlıdır. Test düğmesi, telefon izinlerini denemek için yerel bir bildirim gösterir.

1. Uygulamayı yayıncının Expo hesabındaki projeye bağla. Proje kimliği `app.json` içindeki `extra.eas.projectId` veya derlemedeki `EXPO_PUBLIC_EAS_PROJECT_ID` ile gelir.
2. Firebase içinde `com.alinirmi.app` için bir Android uygulaması kaydet. Firebase istemci yapılandırmasının yolunu derlemede `ALINIR_GOOGLE_SERVICES_FILE` olarak ver. FCM v1 servis hesabı anahtarını Expo **Credentials** bölümüne yükle. Yerel test paketinin kimliği `com.alinirmi.app.localtest`. Bu kimlik için uzaktan gönderim istenirse kendi Firebase kaydı gerekir. [Expo FCM kurulumu](https://docs.expo.dev/push-notifications/fcm-credentials/)
3. Apple Developer üyeliği üzerinde `com.alinirmi.app` kimliğine **Push Notifications** yeteneğini ekle ve APNs anahtarını Expo **Credentials** üzerinden bağla. Cihazda çalışacak imzalı paket oluştur. [Expo bildirim kurulumu](https://docs.expo.dev/push-notifications/push-notifications-setup/)
4. Expo **Push Security** ayarını aç. `ALINIR_EXPO_PUSH_ACCESS_TOKEN` değerini yalnız sunucuya ekle ve `ALINIR_PUSH_ENABLED=1` ile gönderimi aç. Android ve iOS'ta birer gerçek cihazla uygulama kapalıyken yorum bildirimi, hedef fiyat ve bildirime dokununca doğru sorunun açılmasını ayrı ayrı dene. [Expo gönderim güvenliği](https://docs.expo.dev/push-notifications/sending-notifications/#additional-security)

## Android çökme raporları

Firebase istemci yapılandırması sağlanan Android derlemesinde Crashlytics gönderimi varsayılan olarak kapalıdır. **Profil → Gizlilik ve destek → Android çökme raporlarını gönder** seçeneği cihazda saklanır. Uygulama açıldığında bekleyen raporlar seçime göre gönderilir veya silinir. Hesap kimliği ve uygulama içeriği rapora eklenmez. [Crashlytics veri işleme](https://firebase.google.com/support/privacy)

`ALINIR_ANDROID_LOCAL_TEST=1` ve `ALINIR_ANDROID_CRASH_TEST=1` ile oluşturulan test paketinde bu seçenek açılınca **Çökme testi başlat** düğmesi görünür. Testi çalıştır, uygulamayı yeniden aç ve Firebase’de `com.alinirmi.app.localtest` için **Alinir Mi Crashlytics test** raporunu kontrol et. [Firebase Android test adımları](https://firebase.google.com/docs/crashlytics/android/test-implementation)

## Yönetici paneli

Windows'ta **Yonetici-Paneli.cmd** dosyasına çift tıkla. Yerel APK'nın test veritabanı varsa panel onu açar. Kullanıcı adı `operator` ve oturum parolası açılan pencerede görünür. Panel adresi [127.0.0.1:4389/admin](http://127.0.0.1:4389/admin) ve bağlantı yalnız bu bilgisayardan çalışır. Pencereyi açık bırak.

Başka bir yerel test veritabanını kullanmak için `node scripts/admin.mjs "veritabanı-dosyası"` komutunu çalıştır. Her başlangıçta yeni parola üretilir.

Panelde şikâyetleri ve fotoğrafları inceleyebilir, bildirilen soruyu veya yorumu gizleyip geri açabilir, hesabı geçici olarak askıya alabilir ve destek taleplerini kapatabilirsin. İşlemler panelin geçmişinde görünür. Hesap silme taleplerini, talep sahibinin kimliğini doğruladıktan sonra `scripts/review.mjs` aracında işle.

Şikâyetler, talepler ve işlem geçmişi 100 kayıtlık sayfalar halinde açılır. **Sonraki sayfa** ile daha eski kayıtlara ulaşabilirsin. Taleplerde açık ve kapatılan kayıtların sayfaları ayrıdır.

Canlı panel için `node scripts/admin-enroll.mjs` komutu geçici kayıt dosyalarını kullanıcının özel dizinine yazar. Doğrulama uygulamasına `authenticator-key.txt` anahtarını zaman tabanlı kod olarak ekle. `operator-password.txt` parolasını parola yöneticisine kaydet. Railway’de sonuna eğik çizgi eklenmemiş HTTPS adresini `ALINIR_ADMIN_ORIGIN` olarak, iki anahtarı da mühürlü `ALINIR_ADMIN_KEY` ve `ALINIR_ADMIN_TOTP_SECRET` değişkenleri olarak tanımla. **operator** adı ve parolayla giriş yaptıktan sonra telefonun ürettiği altı haneli kodu gir. Doğrulama ve oturum kapatma işlemi denendikten sonra geçici kayıt dosyalarını sil.

Canlı panel ilk girişten sonra aynı tarayıcıda 30 dakika geçerli bir oturum açar. Şikâyetler, fotoğraflar ve yönetim işlemleri bu oturumu kullanır. **Oturumu kapat** düğmesi geçerli oturumu iptal eder.

## Şifreli yedek

`ALINIR_BACKUP_KEY` için 32 rastgele bayttan oluşan 64 haneli bir onaltılık değer kullan. Anahtarı arşivlerden ayrı ve erişimi kısıtlı bir yerde sakla. Veritabanının şifreli bir kopyasını almak için `node scripts/backup-archive.mjs create <veritabanı> <yeni-arşiv>` komutunu çalıştır. Geri yükleme provasını `node scripts/backup-archive.mjs restore <arşiv> <yeni-sqlite-dosyası>` ile ayrı bir dosyada yap. Komut arşivin kimliğini ve SQLite bütünlüğünü doğrular, mevcut hedefin üzerine yazmaz.

### Ayrı depolamaya otomatik yedek

Railway’de özel S3 uyumlu deponun adı için `ALINIR_BACKUP_S3_BUCKET`, HTTPS adresi için `ALINIR_BACKUP_S3_ENDPOINT`, bölgesi için `ALINIR_BACKUP_S3_REGION` ve erişim için `ALINIR_BACKUP_S3_ACCESS_KEY_ID` ile `ALINIR_BACKUP_S3_SECRET_ACCESS_KEY` tanımlanır. Cloudflare R2 bölgesi `auto` olur. `ALINIR_BACKUP_S3_PREFIX` varsayılan olarak `alinir-mi/beta` değerini alır. Arşiv için `ALINIR_BACKUP_KEY` de gereklidir.

Tigris için S3 adresi `https://t3.storage.dev`, imzalama bölgesi `auto` olur. Beta yedekleri Frankfurt’taki özel Standard depoya gider. Railway anahtarı yalnız `alinir-mi/beta/sqlite/` altına nesne yazabilir. Tigris bu konumdaki arşivleri yedi gün saklar. [Tigris S3 bağlantısı](https://www.tigrisdata.com/docs/sdks/s3/)

Sunucu günlük yedeği 02.00 UTC’den itibaren alır ve geçici hata olursa yaklaşık 15 dakika sonra tekrar dener. Şifreli dosya `<prefix>/sqlite/YYYY-MM-DD.alinir.enc` yoluna gider. Aynı günün ilk başarılı yedeği korunur. Saklama süresi, depoda bu yol için ayrı bir yaşam döngüsü kuralıyla belirlenir.

Elle yükleme gerektiğinde `node scripts/backup-offsite.mjs upload YYYY-MM-DD <kaynak-sqlite>` kullanılır. Kurtarma provasındaki arşivi yetkili Tigris konsolundan indirip `node scripts/backup-archive.mjs restore <arşiv> <yeni-sqlite-dosyası>` ile aç. Ayrı, okuma izinli S3 anahtarı varsa `node scripts/backup-offsite.mjs restore YYYY-MM-DD <yeni-sqlite-dosyası>` da kullanılabilir. Prova hedefi canlı veritabanından ayrı tutulur. Beta arşiv anahtarının kurtarma kopyası, kurulum bilgisayarındaki `AlinirMi/RecoveryKeys/beta-archive-key.dpapi` dosyasında Windows kullanıcısına bağlı olarak korunur.

### Fotoğrafları Tigris S3’te saklama (canlı medya)

Varsayılan olarak yüklenen fotoğraflar SQLite içindeki `media` tablosunda saklanır. Canlı Railway ortamında 500 MB diski doldurmamak için S3 uyumlu medya deposunu şu ortam değişkenleriyle açabilirsin:

- `ALINIR_MEDIA_S3_BUCKET`: Tigris (veya R2/S3) depo adı
- `ALINIR_MEDIA_S3_ENDPOINT`: `https://t3.storage.dev`
- `ALINIR_MEDIA_S3_REGION`: `auto`
- `ALINIR_MEDIA_S3_PREFIX`: `alinir-mi/media` (yedeklerden ayrı ön ek)
- `ALINIR_MEDIA_S3_ACCESS_KEY_ID` ve `ALINIR_MEDIA_S3_SECRET_ACCESS_KEY`: yalnızca `alinir-mi/media/` altına okuma/yazma/silme yetkili anahtar

Bu ayarlar tanımlandığında `/health` yanıtı `"mediaStorage": "s3"` döner; yeni yüklenen fotoğraflar doğrudan Tigris’e yazılır, SQLite’ta yalnızca referans tutulur ve `GET /media/:id` yanıtları `ETag` + `Cache-Control: private, max-age=86400, immutable` (`304 Not Modified`) ile S3’e tekrar gitmeden servis edilir.

Daha önce SQLite içine yazılmış fotoğrafları Tigris’e taşımak için önce önizleme yapıp ardından doğrulamalı göçü çalıştırabilirsin:

```sh
# 1) Kaç fotoğraf taşınacağını gör (hiçbir şeyi değiştirmez)
npm run migrate:media -- --dry-run

# 2) S3'e yükle, SHA-256 ile doğrula, SQLite blob'larını temizle ve disk alanını geri al
npm run migrate:media -- --vacuum
```

## Hesap kurtarma ve beta desteği

E-posta doğrulama ve kurtarmayı açmak için Resend'de gönderen alanını doğrula. Sunucunun gizli ayarlarına `ALINIR_EMAIL_API_KEY` ve `ALINIR_EMAIL_FROM` ekle. Şifreli hesaplar **Hesap ve güvenlik** bölümünden adreslerini doğrulayabilir. Kurtarma kodu 15 dakika içinde bir kere kullanılır (TR/EN markalı HTML + düz metin e-posta olarak gönderilir). Mevcut kurtarma anahtarı da kullanılabilir. [Resend gönderen alanları](https://resend.com/docs/dashboard/domains/introduction)

Canlıya (Railway) çıkmadan önce tüm ortam değişkenlerinin eksiksiz ve geçerli olduğunu (gizli anahtar yazdırmadan) tek komutla kontrol edebilirsin:

```sh
npm run check:prod
# Beta kritik ayarlar eksikse hata kodu (exit 1) döndürür:
npm run check:prod -- --strict
```

**Profil → Gizlilik ve destek** içinde hata bildirimi formu ve otomatik JavaScript hata raporu tercihi bulunur. Hata raporları yönetici panelinin talepler bölümüne gider. Kullanıcının şikâyet sonuçları zil menüsündeki **Şikâyetlerim** bölümüne düşer.

Yayın, hukuki metinler, destek kuyruğu ve cihaz testleri [yayın hazırlık raporunda](YAYIN-HAZIRLIK.md) yer alır.

## Doğrulama

İstemci açılışta `GET /bootstrap` ile yalnızca ilk akış sayfasını, kullanıcının kayıt/takip/bildirim soruları ve ilgili profil özetlerini alır; değişiklik kontrolünü `GET /sync` (`ETag` / `304`) ile yapar. `POST /action` istekleri `X-Alinir-Mode: delta` başlığıyla yalnızca değişen soruyu ve profili döner (eski istemciler için geriye uyumlu `GET /state` ve tam yanıt modu korunur). Akış devam sayfaları `GET /feed?view=all&includePeople=1&cursor=...`, üye profilleri `GET /members/:id`, arama `GET /search`, sıralama `GET /rankings` ve ürün profilleri `GET /products/detail` uçlarından isteğe bağlı yüklenir.

```sh
npm run check
```
