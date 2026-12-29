# Alınır mı? · Yayın Hazırlığı ve Beta Durumu

Son güncelleme: 23 Aralık 2026 · Sürüm `0.1.10` (`Expo SDK 58`, `React Native 0.88.1`, `Node >= 24.15`)  
Hedef: Türkiye öncelikli 18+ beta (Türkçe ve İngilizce) · GitHub: `Nerplax/alinir-mi` (`main`)

---

## 1. Genel Durum Özeti

Uygulamanın çekirdek ürün döngüsü, bulut altyapısı, S3 medya/yedekleme akışı, kimlik/rozet sistemi ve test kapsamı **kapalı beta** için hazır durumda. **Açık Türkiye betası** öncesinde teknik sertleştirme işleri bu turda kapatılıyor; mağaza ve hukuki yayın için aşağıdaki **dış servis ve yasal onaylar** bekliyor.

### Canlı Altyapı (Doğrulanmış)

| Bileşen | Durum | Detay |
| --- | --- | --- |
| **API Sunucusu** | ✅ Canlıda | Railway `energetic-encouragement` (`iad`, `/data` 500 MB), `Nerplax/alinir-mi@main` otomatik dağıtım, `node server/index.mjs` |
| **Medya Depolama** | ✅ S3 Etkin | Railway `alinir-media` bucket (`mediaStorage: "s3"`), ikili yükleme (`POST /media/upload`) ve SigV4 imzalı URL yönlendirmesi |
| **Şifreli Yedekleme** | ✅ Etkin | Avrupa (`ams`) `alinir-backups` bucket (`backupOffsite: true`), günlük 05.00 TR şifreli SQLite arşivi (`2026-12-23.alinir.enc` doğrulandı) |
| **Kesinti İzleme** | ✅ UP | Better Stack monitör `5327456` (`/health` 3 dk aralıkla) |
| **Push Bildirimleri** | ✅ Android Doğrulandı | Expo Push + FCM (`alinir-mi-bildirim`), fiziksel Android’de teslim ve soru açma doğrulandı; iOS APNs bekliyor |
| **Çökme Raporları** | ✅ Android Doğrulandı | İsteğe bağlı Firebase Crashlytics (varsayılan kapalı), 0.1.10 (11) sürümünde test raporu doğrulandı |
| **Yönetici Paneli** | ✅ Canlıda | HTTPS + Basic Auth + TOTP (2FA) + 30 dk `__Host-` oturum çerezi |
| **E-posta Kurtarma** | ⏳ Bekliyor (`false`) | Kod hazır (Resend TR/EN HTML+metin 6 haneli OTP); doğrulanmış özel alan adı + `ALINIR_EMAIL_API_KEY` / `ALINIR_EMAIL_FROM` gerekiyor |

---

## 2. Aralık 2026 Teknik Kapanışları

- [x] **Ölçeklenebilir veri ve medya mimarisi:** Açılışta tam `/state` indirme yerine `GET /bootstrap`, hafif `GET /sync` (`ETag`/`304`), `POST /action` (`X-Alinir-Mode: delta`), sayfalı `GET /feed`, SQLite FTS5 destekli `GET /search`, `GET /rankings`, `GET /products/detail`, `GET /members/:id`, `GET /me/posts` ve binary `POST /media/upload` uçları canlıda.
- [x] **Kullanıcı adı (`@kullanıcı_adı`) + İsim sistemi:** 3–20 karakter kuralı, rezerve sistem adları, `GET /username-available`, SQLite benzersiz indeks, 14 gün değiştirme bekleme süresi, hesap silmede anında serbest bırakma ve tüm kartlarda tutarlı gösterim.
- [x] **2 katmanlı rozet sistemi:** Bronz/Gümüş/Altın kategori uzmanlığı, 5 güven rozeti (*Gerçek Deneyimci*, *Muadil Avcısı*, *Fiyat Dedektifi*, *Kararsız Dostu*, *Erken Katılımcı*), `member_badge_signals` `O(K)` SQLite indeksi, vitrin rozeti seçimi ve kart başına tek sade etiket.
- [x] **GitHub + Railway otomatik dağıtım + S3 medya & `ams` şifreli yedek:** İkili APK/AAB dosyaları depodan çıkarıldı, `alinir-media` ve `alinir-backups` bağlandı, canlı `/health` doğrulandı.
- [x] **Beta öncesi güvenlik, DoS ve proxy/CORS sertleştirmesi:** Canlıda (`NODE_ENV=production`) eski `GET /state` ucu `410 Gone` ile kapatıldı, tüm `GET` okuma uçlarına hız sınırı (`readHeavy`: 45/dk, `readLight`: 180/dk) ve bellek üst sınırı eklendi, `/legal/*` formları `clientIp(..., trustProxy)` ile proxy-uyumlu hale getirildi, canlıda “Yerel test sürümü” taslak metni kaldırıldı, e-posta başına 10 başarısız deneme / 15 dk brute-force kilidi eklendi ve `shared/policy.ts` metinleri temizlendi.
- [x] **Gerçekçi beta moderasyonu ve yönetici paneli:** Spam/bahis/link flood/ağır küfür/tekrar karakter ve duplicate kopya filtresi eklendi, 3 farklı kullanıcı şikâyetinde otomatik geçici gizleme (`hidden_content`) aktif edildi, yeni şikâyet/destek/silme taleplerinde Resend tabanlı yönetici e-posta uyarısı (`ALINIR_ADMIN_ALERT_EMAIL`) bağlandı; `/admin` paneline arama, kategori/neden filtresi, **Üyeler** sekmesi ve tek tık **Gizle ve hesabı askıya al** eklendi.
- [x] **İlk açılış sürtünmesini kırma & akıllı push:** 18+ sözleşme onayı sonrası salt-okunur misafir gezinti (`ALINIR_GUEST_BROWSE`, varsayılan açık; istenirse `0` ile kapatılabilir) ve etkileşim anında açılan giriş penceresi (`Sheet`) eklendi; push bildirimlerine ürün adı eklendi (yorum içeriği yine gizli) ve kendi/takip edilen sorularda tek dokunuşlu bağlamlı bildirim açma şeridi (`PushPromptBanner`) eklendi.
- [x] **Frontend performans, null-safety ve UX sadeleştirme:** Eksik `state.people[...]` kayıtlarında çökme korumaları eklendi, `modelIndex` yalnızca `posts`/`photos` değiştiğinde hesaplanacak şekilde ayrıldı, `state.posts` istemci önbelleği 240 soruyla (kullanıcının kendi/kayıtlı/takip soruları korunarak) sınırlandı, `FeedCard` ve `QuestionRow` `React.memo` ile sarıldı; `QuestionForm.tsx` 30 saniyede soru sor akışına indirildi, `SurfaceCard` ile içerik ekranları yumuşatıldı ve varsayılan `list` akışına satır içi hızlı oy eklendi.
- [x] **Kayıtta e-posta doğrulama, orta vadeli ölçekleme ve görsel moderasyon:** Resend açıldığında kayıt anında otomatik 6 haneli doğrulama kodu ve karşılama doğrulama kartı hazır; `/search` ve `/rankings` SQLite alt kategori pushdown + `feedRev` tabanlı gizlilik korumalı önbellek ve `entry_helpful_index` haftalık yanıt sorgusuyla hızlandırıldı; `/sync` tek indeksli sayaç + `feedRev`/`memberRev` ayrımıyla gereksiz arka plan `/bootstrap` çekimlerini azalttı; SHA-256 görsel yasak listesi (`blocked_media_hashes`), `/admin` görsel engelleme ve harici görsel tarayıcı ucu (`ALINIR_IMAGE_MODERATION_URL`) eklendi.

---

## 3. Açık Türkiye Betası İçin Bekleyen Dış İşler (Kod Dışı Engeller)

Bu maddeler dış hesap/hukuk onayı gerektirir; kod altyapıları hazırdır:

1. **Özel Alan Adı ve Canlı E-posta (Resend):**
   - Kalıcı bir alan adı (örn. `alinirmi.com` / `api.alinirmi.com`) bağlanmalı.
   - Resend üzerinden DNS doğrulaması yapılıp Railway’de `ALINIR_EMAIL_API_KEY`, `ALINIR_EMAIL_FROM` ve isteğe bağlı `ALINIR_ADMIN_ALERT_EMAIL` tanımlanmalı.
   - Aynı alan adıyla `ALINIR_CORS_ORIGINS`, `ALINIR_ADMIN_ORIGIN`, `GOOGLE_REDIRECT_URI` ve mağaza `/legal/*` bağlantıları güncellenmeli.
2. **Google Play Hesap Doğrulaması ve Kapalı Test:**
   - Play Console bireysel geliştirici adres/kimlik doğrulaması bekleniyor (uygulama oluşturma açıldığında imzalı `0.1.10+` AAB yüklenecek).
   - Bireysel Play hesaplarında üretime geçiş için en az **12 testçinin 14 gün kesintisiz kapalı testi** tamamlanmalı.
   - Veri Güvenliği beyanı taslağı: [release/android/GOOGLE-PLAY.md](release/android/GOOGLE-PLAY.md).
3. **Google OAuth Yayına Alma:**
   - Google Cloud `alinir-mi-516016` projesi şu an **External / Testing** modunda. Özel alan adı doğrulaması sonrası **Production** moduna alınmalı.
4. **Apple Developer Programı ve iOS Kabul Testi:**
   - Üyelik sonrası `com.alinirmi.app` için Sign in with Apple anahtarı, APNs push anahtarı, Railway `APPLE_*` değişkenleri, TestFlight paketi ve fiziksel iPhone testi tamamlanmalı.
5. **Yayıncı Bilgileri, KVKK ve 18+ Yaş Doğrulama Kapsamı:**
   - Railway’de `ALINIR_OPERATOR`, `ALINIR_ADDRESS`, `ALINIR_CONTACT` gerçek yayıncı ve destek bilgileriyle doldurulmalı.
   - Türkiye sosyal ağ sağlayıcı yönetmeliği kapsamında 18+ teknik yaş doğrulama (e-Devlet belirteci) ve misafir gezinti sınırı hukuken teyit edilmeli (gerekirse `ALINIR_GUEST_BROWSE=0` ile misafir okuma tek ayarla kapatılabilir).
   - Veri saklama süreleri, yurt dışı aktarım (ABD `iad` API/medya + Avrupa `ams` yedek) ve KVKK aydınlatma metni bir hukukçuyla kesinleştirilmeli.
   - Moderasyon sorumlusu ve günlük şikâyet/silme talebi inceleme düzeni belirlenmeli.

---

## 4. Üretim Öncesi Doğrulama Komutları

- **Kod ve test kontrolü:** `npm run check` (`tsc --noEmit`, TR/EN i18n kontrolü ve tüm sunucu/istemci testleri)
- **Canlı ortam değişkeni denetimi:** `npm run check:prod -- --strict`
- **Web paylaşım paketi:** `node node_modules/expo/bin/cli export --platform web --output-dir public-web`
- **Şifreli yedek geri yükleme provası:** `node scripts/backup-archive.mjs restore <arşiv> <yeni-sqlite-dosyası>`
- **Hesap silme / talep inceleme CLI:** `node scripts/review.mjs <veritabanı-yolu> list`

---

## 5. Mağaza Paketi Cihaz Kabul Senaryoları

İmzalı mağaza paketleri (Android iç test AAB ve iOS TestFlight) çıktığında fiziksel cihazda şu 6 senaryo tekrar doğrulanacak:

1. **İlk açılış ve misafir gezinti:** Sözleşme/18+ onayı sonrası akışı ve soru detayını okuma; oy/yorum denemesinde giriş ekranının sorunsuz açılması.
2. **Giriş, kayıt ve kurtarma:** E-posta kaydı + e-posta doğrulama + şifre sıfırlama, Google tek tık giriş, iOS’ta Apple ile giriş ve hesap silme.
3. **Medya ve S3 önbelleği:** 6 fotoğraflı soru paylaşma, S3 302 imzalı URL ile Android/iOS’ta fotoğrafların sorunsuz yüklenmesi, galeri yakınlaştırma/kapatma ve çevrimdışı taslak.
4. **Canlı etkileşim ve bildirimler:** İkinci cihazdan oy, hedef fiyat, yorum, muadil önerisi ve push bildiriminin ürün adıyla gelip doğru soruyu açması.
5. **Güvenlik ve moderasyon:** İçerik bildirme, 3 şikâyette otomatik gizleme, kullanıcı engelleme/kaldırma ve yönetici panelinden geri açma.
6. **Performans ve kararlılık:** Uzun akışta kaydırma akıcılığı, klavye uyumu, arka plana alıp dönme ve ağ kesintisinde toparlanma.
