# Alınır mı? — Çalışma Özeti ve Devir Planı

Tarih: 23 Aralık 2026  
Çalışma klasörü: `c:\Users\HP\Desktop\0.1 alpha - Kopya` (Git deposu aktif, dal: `main`)  
GitHub Deposu: `https://github.com/Nerplax/alinir-mi` (özel / private)  
Uygulama sürümü: `0.1.10` (`Expo SDK 58`, `React Native 0.88.1`, `Node >= 24.15`, `node:sqlite`)

---

## 1. Tamamlanan 3 Aşama Özeti

Tüm değişiklikler uçtan uca doğrulandı (`npm run check`: **0 TypeScript hatası**, **704 TR/EN i18n metni doğrulandı**, **85 / 85 test geçti**):

### Aşama 1: GitHub + Railway + Depolama (Sıfır Kayıp)
- **`.gitignore` temizliği:** `*.apk`, `*.aab`, `*.keystore`, `*.jks` eklendi (`release/android/` altındaki ~340 MB ikili dosyalar hariç tutuldu; `GOOGLE-PLAY.md` ve mağaza görselleri korundu).
- **Git & GitHub:** Yerel Git deposu `main` dalında başlatıldı, `Nerplax/alinir-mi` özel GitHub reposu oluşturuldu ve tüm temiz commit'ler `main` dalına yüklendi.
- **S3 Medya & Yedek Depoları:**
  - `alinir-media` (`a6eedbc9-b8af-45e3-8ae1-8f89e63a5094`, `iad`) bucket'ı `${{alinir-media.*}}` referanslarıyla (`ALINIR_MEDIA_S3_*`, prefix `alinir-mi/media`) Railway `energetic-encouragement` servisine bağlandı.
  - Cloudflare R2 panelden kapalı olduğu için (`HTTP 403 code 10042`), Avrupa (`ams`) bölgesinde yeni **`alinir-backups`** (`7aa26cdb-9958-40db-b268-ea50abc31677`, bucket `alinir-backups-o5841vd7ko`, `https://t3.storageapi.dev`, `virtual-host`) Railway Bucket'ı oluşturuldu ve `${{alinir-backups.*}}` referanslarıyla bağlandı.
  - Mevcut mühürlü `ALINIR_BACKUP_KEY` (ve `ALINIR_ADMIN_KEY`, `ALINIR_ADMIN_TOTP_SECRET`, `ALINIR_EXPO_PUSH_ACCESS_TOKEN`) anahtarlarına **hiç dokunulmadı**.
  - `server/offsite-backup.mjs`: Railway Bucket'ların (`t3.storageapi.dev`) `virtual-host` URL stilini otomatik tanıması için `forcePathStyle` mantığı güncellendi (`ALINIR_BACKUP_S3_FORCE_PATH_STYLE` ile de geçersiz kılınabilir).
  - Railway `energetic-encouragement` başlatma komutu (`startCommand`) `node server/index.mjs` olarak ayarlandı (değişkenler `skipDeploys: true` ile kaydedildi, çalışan canlı servis kesintiye uğratılmadı).
- **Canlı Dağıtım & Doğrulama (Tamamlandı):**
  - `energetic-encouragement` servisi `Nerplax/alinir-mi` (`main`) reposuna bağlandı ve dağıtım (`68313c02-8da7-42ee-b242-a0f3d31050bd`) **SUCCESS** ile yayına alındı.
  - Canlı `GET /health` yanıtı: `{"ok":true,"mediaStorage":"s3","emailRecovery":false,"pushEnabled":true,"backupOffsite":true}`.
  - İlk şifreli yedek (`alinir-mi/beta/sqlite/2026-12-23.alinir.enc`) Avrupa (`ams`) bölgesindeki `alinir-backups` deposuna otomatik yüklendi.
  - Better Stack monitörü (`5327456`, `Alınır mı? Beta API`) dağıtım sonrası kontrolde **UP** olarak doğrulandı.

### Aşama 2: Kullanıcı Adı (`@kullanıcı_adı`) + İsim Sistemi
- **Ortak Doğrulama & Kurallar (`shared/username.ts`, `shared/model.ts`):**
  - `3–20` karakter, küçük harf (`a-z`, `0-9`, `.`, `_`), harf/rakam başlangıcı, ardışık `..` ve sonda `.` engeli; rezerve sistem adları (`admin`, `operator`, `destek`, `support`, `alinirmi`, `mod`, `moderator`, `system`, `root`, `api`, `legal`, `help`) korumalı.
  - `14 gün` değiştirme bekleme süresi (`USERNAME_CHANGE_COOLDOWN_MS`), kalan gün hesaplaması ve Türkçe karakter dönüşümlü benzersiz başlangıç slug üreticisi (`slugifyUsernameBase`).
- **SQLite & API (`server/api/schema.mjs`, `server/accounts.mjs`, `server/api/actions-social.mjs`, `server/api.mjs`):**
  - `member_public.username` sütunu ve `CREATE UNIQUE INDEX member_public_username ON member_public(LOWER(username)) WHERE username IS NOT NULL` ile kesin benzersizlik.
  - `GET /username-available?u=...`: Misafir kayıt akışında ve oturumlu hesaplarda çalışan, hız sınırlı (`interactive`) anlık uygunluk ucu.
  - Sunucu açılışında mevcut kayıtlı hesaplara (ve demo yazarlara) otomatik benzersiz başlangıç kullanıcı adı atanır; bu otomatik atama `usernameChangedAt` olmadan yapıldığı için kullanıcının **ilk değişikliği 14 gün kilidine takılmaz**, sonraki değişikliklerde **14 gün** kuralı uygulanır.
  - Hesap silindiğinde kullanıcı adı benzersiz indeksten anında serbest kalır.
- **Arayüz & Gösterim (`UsernameField.tsx`, `identity.tsx`, `AuthForm.tsx`, `ProfileEditor.tsx`, `MemberProfile.tsx`, `Notifications.tsx`, `Comments.tsx`, `ProductPages.tsx`, `Account.tsx`, `SettingsScreen.tsx`):**
  - Akış kartları, yorumlar, soru detayı, muadil önerileri, karşılaştırma gerekçeleri, bildirimler, haftanın yanıtları ve ürün sayfalarında `@kullanıcı_adı` görünür.
  - Profil üst kartında **İsim üstte**, hemen altında **`@kullanıcı_adı`** yer alır.
  - Kayıt, Google/Apple ilk kurulum (onboarding) ve profil düzenleme ekranlarında `@` ön ekli, anlık uygunluk kontrollü ve 14 gün kuralını gösteren `UsernameField` bileşeni eklendi.
  - Tüm TR/EN çeviriler `src/i18n/messages-en.ts` ve `src/i18n/locale.ts` içine işlendi.

### Aşama 3: Yeni Rozet Sistemi (2 Katmanlı Mimari)
- **Model & Paylaşılan Kurallar (`shared/badges.ts`, `shared/model.ts`, `shared/community.ts`):**
  - **Kademeli Kategori Uzmanlığı:** Bronz/Rehber (3 yanıt, ≥3 kişi) · Gümüş/Uzman (10 yanıt, ≥8 kişi) · Altın/Usta (25 yanıt, ≥20 kişi).
  - **5 Güven Rozeti:** `experience` (*Gerçek Deneyimci*), `alternative` (*Muadil Avcısı*), `price` (*Fiyat Dedektifi*), `helper` (*Kararsız Dostu*), `pioneer` (*Erken Katılımcı* — alfa/beta dönemindeki kayıtlı üyelere kalıcı).
  - **Tek Sade Etiket Kuralı (`resolveCardBadge`):** Yorum ve muadil kartlarında o sorunun kategorisinde rozet varsa seviye rengiyle öncelikli olarak o görünür; yoksa kullanıcının seçtiği **öne çıkan vitrin rozeti** (`featuredBadge`) tek etiket olarak görünür.
- **Verimli `O(K)` SQLite İndeksi (`server/api/schema.mjs`, `server/api/actions-social.mjs`, `server/accounts.mjs`, `server/api.mjs`):**
  - `member_badge_signals` tablosu ve `entry_helpful_index.isAlternative` sütunu ile tüm rozet sinyalleri tam tablo taraması (`allPosts`) olmadan `O(K)` hızda hesaplanır.
  - Gizlenen, silinen veya engellenen içerikler ile hesap silme işlemlerinde rozetler ve geçersiz kalan `featuredBadge` anında düşer.
  - `action.type === 'featuredBadge'` ile kullanıcı yalnızca kazandığı rozetlerden birini vitrine sabitleyebilir veya kaldırabilir.
- **Tasarım & Arayüz (`theme.tsx`, `BadgePill.tsx`, `BadgeShowcase.tsx`, `MemberProfile.tsx`, `Comments.tsx`, `QuestionDetail.tsx`):**
  - 5 tema paleti (`teal`, `pastel`, `blue`, `violet`, `amber`) ve açık/koyu mod için WCAG AA ≥4.5:1 kontrastlı `badgeBronze`, `badgeSilver`, `badgeGold`, `badgeBlue` tokenları eklendi (renk tek başına kullanılmaz; her rozet Lucide SVG ikonu + metin taşır).
  - Profildeki **Rozetler** sekmesi üstte **Öne çıkan vitrin + Kazanılan rozetler** (seviye ve sonraki kademe çubuğu + *Öne çıkar / Vitrinde* seçicisi), altta **Kilitli rozetler ve ilerleme çubukları (`X / Y`)** + **Kategori uzmanlığı seviyeleri** rehberini gösterir.

---

## 2. Doğrulanmış Dış Servis Durumu

| Servis | Durum | Kaynak / Not |
| --- | --- | --- |
| **GitHub** | ✅ Yayında | `https://github.com/Nerplax/alinir-mi` (özel repo, `main` dalı güncel). *Not: Yerel Windows Git Credential Manager oturumu kapalı olduğu için uzak aktarım bağlı `gh` eklentisi API'si üzerinden yapıldı.* |
| **Railway Servis** | ✅ Canlıda (Otomatik Dağıtım) | `energetic-encouragement` (`e36bdd41-3515-4a6a-826d-88eaa13200ad`, `iad`, `/data` `500 MB`) → `Nerplax/alinir-mi@main` bağlı (`68313c02`, **SUCCESS**). `startCommand: "node server/index.mjs"`. |
| **Railway Medya Bucket** | ✅ Etkin (`mediaStorage: "s3"`) | `alinir-media` (`a6eedbc9-b8af-45e3-8ae1-8f89e63a5094`, `iad`, `alinir-media-amizfae6ahic`). |
| **Railway Yedek Bucket** | ✅ Etkin (`backupOffsite: true`) | `alinir-backups` (`7aa26cdb-9958-40db-b268-ea50abc31677`, `ams`, `alinir-backups-o5841vd7ko`) — `2026-12-23.alinir.enc` yüklendi. |
| **Better Stack** | ✅ UP | Monitör `5327456` (`Alınır mı? Beta API`) → `https://energetic-encouragement-production-0cb39c9e.up.railway.app/health` → **UP**. |
| **Cloudflare** | ✅ Erişim var (R2 pasif) | R2 panelden kapalı (`HTTP 403 code 10042`); yedekler `ams` Railway Bucket'ına yönlendirildi. |
| **Firebase / Expo** | ✅ Doğrulandı | `alinir-mi-bildirim` · `@honeymustard0644/alinir-mi` (`3a3020b5-21d9-495f-b100-2755aba14c25`). |

---

## 3. Tamamlanan Teslim Durumu

- İlk 3 aşama (`GitHub + Railway + Depolama`, `@kullanıcı_adı + İsim`, `Yeni Rozet Sistemi`) canlıya alındı ve doğrulandı.
- **Aşama 4 — Türkiye Beta Sertleştirme ve UX Toparlaması (23 Aralık 2026):**
  - `YAYIN-HAZIRLIK.md` 23 Aralık 2026 gerçek durumuna göre baştan güncellendi.
  - **Güvenlik, DoS ve Proxy/CORS:** `NODE_ENV=production` iken eski `GET /state` ucu `410 Gone` döner; tüm `GET` okuma uçlarında hız sınırı (`readHeavy`: 45/dk, `readLight`: 180/dk) ve bellek üst sınırı (`20.000` anahtar) etkin; `server/legal.mjs` artık `clientIp(req, trustProxy)` kullanır ve canlıda “Yerel test sürümü” taslak satırını göstermez; `shared/policy.ts` taslak ifadeleri temizlendi; `server/accounts.mjs` e-posta başına 10 başarısız deneme / 15 dk brute-force kilidi ve CGNAT dostu IP limiti (60/dk) eklendi; `server/api/prod-check.mjs` yayıncı ve moderasyon uyarı kontrolleriyle genişletildi.
  - **Moderasyon & Yönetici Paneli:** `server/moderation.mjs` spam/bahis/ağır küfür/aşırı tekrar/4+ link ve duplicate kopya filtresi + 3 farklı kullanıcı şikâyetinde otomatik geçici gizleme (`ALINIR_AUTO_HIDE_REPORTS`) kazandı; `server/recovery-email.mjs` içine Resend tabanlı `adminAlertTransport` (`ALINIR_ADMIN_ALERT_EMAIL`) eklendi; `server/admin.mjs` arama/filtre, **Üyeler** sekmesi ve tek tık **Gizle ve hesabı askıya al** (`hide_and_suspend`) kazandı.
  - **Misafir Salt-Okunur Gezinti & Akıllı Push:** `ALINIR_GUEST_BROWSE` (varsayılan açık; `0` ile kapatılabilir) ile 18+ sözleşme onayı sonrası misafir kullanıcı akışı, detayları, aramayı ve fotoğrafları salt-okunur gezebilir; oy/yorum/soru/kaydet/upload denemesinde giriş penceresi (`Sheet`) açılır (`403` koruması sunucuda kesin). `server/push.mjs` bildirim gövdesine ürün adını ekler (yorum metni gizli kalır); `DeviceNotifications.tsx` içine soru detayında beliren bağlamlı `PushPromptBanner` eklendi.
  - **Frontend Performans & Crash Koruması:** `QuestionDetail.tsx` ve `Discover.tsx` `state.people[...]` null-safety düzeltildi; `App.tsx` `modelIndex` yalnız `posts`/`photos` değişiminde çalışacak şekilde ayrıldı; `stateMerge.ts` önbelleği 240 soruyla (kullanıcı/kayıt/takip soruları sabitlenerek) sınırlandı; `FeedCard` `React.memo` ile sarıldı; `QuestionForm.tsx` altına anlık eksik alan ipucu eklendi.
  - **Bağımlılık Temizliği:** Kullanılmayan `@react-navigation/native`, `@react-navigation/native-stack`, `react-native-screens` ve `@expo/ui` (toplam 20 paket) `package.json` ve `package-lock.json` içinden güvenle kaldırıldı.
- **Aşama 5 — UX Sadeleştirme, Kayıtta E-posta Doğrulama, Ölçekleme ve Görsel Moderasyon (23 Aralık 2026):**
  - **Frontend UX Sadeleştirmesi:** `QuestionForm.tsx` gerçek 30 saniyede soru sor akışına indirildi (üstte kompakt *"Link yapıştır"* çipi, tüm opsiyonel alanlar tek *"Daha fazla detay ekle"* çekmecesinde); `SurfaceCard` ve `SectionHeading` eklenerek `CommunityHub`, `ProductPages` ve `Discover` ekranlarındaki ayar-paneli ağırlığı yumuşatıldı; varsayılan akış görünümü `list` (`feedViewRevision: 2`) yapılarak satırlara tek dokunuşlu **Al / Alma** ve karşılaştırma hızlı oyu eklendi (üstten `cards` geçişi korunuyor).
  - **Kayıtta Otomatik E-posta Doğrulama:** `POST /action` (`op: 'register'`, `sendVerifyEmail: true`) Resend aktifken 6 haneli doğrulama kodunu otomatik gönderir; ilk karşılama ekranında (`ProfileEditor`) isteğe bağlı 6 haneli doğrulama kartı eklendi.
  - **Orta Vadeli Ölçekleme:** `GET /search` ve `GET /rankings` alt kategori (`sub`) filtrelerini SQLite `post_index` sorgusuna indirger, `weeklyAnswers` yalnız `entry_helpful_index` üzerinden taranır ve `feedRev` + `excluded` tabanlı 45 sn önbellek (kişiye özel gizli alanlar her okuyucuda taze yansıtılarak) eklendi; `GET /sync` tek indeksli `unreadReceiptsCount` ve `feedRev`/`memberRev` ayrımı ile arka planda gereksiz `/bootstrap` yükünü keser (`15–60 sn` aralık + 60 sn sessiz akış yenileme sınırı).
  - **Görsel Moderasyon Altyapısı:** `server/image-moderation.mjs` ile normalize edilmiş JPEG SHA-256 yasak listesi (`blocked_media_hashes`), `/admin` panelinde `block_photos` düğmesi + `unsafe`/`rights` gizlemede otomatik görsel yasaklama ve opsiyonel harici sınıflandırıcı arayüzü (`ALINIR_IMAGE_MODERATION_URL` / `ALINIR_IMAGE_MODERATION_KEY`) eklendi; `/health` artık `imageModeration` alanını raporlar.
  - **Doğrulama:** Tam `npm run check` ile `tsc --noEmit` (**0 hata**), `check-i18n.mjs` (**734 / 734 TR/EN metni**) ve tüm sunucu/istemci testleri (**92 / 92 geçti**) doğrulandı.
- Bundan sonra `Nerplax/alinir-mi` `main` dalına push yapıldığında Railway otomatik derleyip canlıya alır.
