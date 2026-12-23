# Alınır mı? — Çalışma Özeti ve Devir Planı

Tarih: 23 Aralık 2026  
Çalışma klasörü: `c:\Users\HP\Desktop\0.1 alpha - Kopya` (henüz Git deposu değil)  
Uygulama sürümü: `0.1.10` (`Expo SDK 58`, `React Native 0.88.1`, `Node >= 24.15`, `node:sqlite`)

---

## 1. Bu Sohbette Tamamlananlar

4 somut hata düzeltildi ve regresyon testleriyle doğrulandı (`npm run check`: **0 TypeScript hatası**, **683 i18n metni doğrulandı**, **80 / 80 test geçti**):

1. **Hesap silme & misafir aktarımında S3 medya temizliği + rollback güvenliği**
   - `server/api/media-store.mjs`: `removeById`, `removeByEntry`, `removeByEntries`, `removeUploadsForOwner`, `discardDeletes` eklendi.
   - `server/accounts.mjs`: Ham `DELETE FROM media` çağrıları `hooks.mediaStore` üzerinden yürütüldü; profil silmede sahipsiz `media_uploads` S3 nesneleri de temizleniyor.
   - `server/api.mjs`: `mediaStore` kancası `accounts(...)`'a bağlandı; transaction rollback'te bekleyen S3 silmeleri iptal ediliyor (`discardDeletes`).
2. **CLI hesap silme aracının (`scripts/review.mjs`) indeks & S3 temizliği**
   - `scripts/review.mjs`: `fulfil-deletion` akışı artık `createSchema` + `createMediaStore` kancalarını ve `await mediaStore.flushDeletes()` çağrısını çalıştırıyor (`post_index`, `posts_fts`, `member_post_activity`, diğer üyelerin `saved`/`following`/`notices` referansları ve S3 nesneleri temizleniyor).
3. **Yönetici paneli S3 fotoğraf okuma & `/sync` ETag geçersiz kılma**
   - `server/admin.mjs` & `server/api.mjs`: `GET /admin/photo` artık `mediaStore.readPhoto(id)` üzerinden S3/SQLite ortak okuyarak JPEG baytlarını proxy'liyor (`img-src 'self'` CSP uyumlu).
   - `hide`/`unhide`/`suspend`/`restore` işlemleri `onContentChanged` (`schema.bumpFeedRev`), şikâyet kapanışları (`dismiss` dahil) `onMemberChanged` (`schema.bumpMemberRev`) tetikliyor.
4. **Akış ilan türü filtresinin sunucu sayfalamasına bağlanması**
   - `src/services/connection.ts`: `readFeed` artık opsiyonel `kind?: 'poll' | 'comparison'` parametresini `GET /feed?kind=...` olarak iletiyor.
   - `src/features/feed/FeedScreen.tsx`: `FeedView` anahtarı, sayfa sınırı ve konum önbelleği `feed + postKind` olarak ayrıldı; liste görünümünde `boundary.cursor && !posts.length` durumunda sonsuz skeleton kilidi giderildi.
5. **Regresyon testleri**
   - `server/api-enhanced.test.mjs` içine 4 yeni uçtan uca test eklendi (toplam 80 test yeşil).

---

## 2. Doğrulanmış Tüm Dış Servis Erişimleri

Bütün ana dış servislere doğrudan erişim kuruldu ve test edildi:

| Servis | Durum | Doğrulanmış Kimlik / Kaynaklar |
| --- | --- | --- |
| **Railway** (`railway_mcp`) | ✅ Tam erişim | Hesap: `Alperen Leblebici` · Proje: `courteous-wholeness` (`ae7515da-e662-469d-ac48-826090b262f9`) · Ortam: `production` (`cd2daad9-323e-4a23-ab5c-4b1f92ba2f51`) · Servis: `energetic-encouragement` (`e36bdd41-3515-4a6a-826d-88eaa13200ad`, bölge `iad`, disk `/data` `500 MB`, son canlı deploy 4 Aralık 2026). |
| **Railway S3 Medya Bucket** | ✅ Oluşturuldu | `alinir-media` (`a6eedbc9-b8af-45e3-8ae1-8f89e63a5094`), bölge `iad`, bucket adı `alinir-media-amizfae6ahic`, endpoint `https://t3.storageapi.dev`, region `auto`, URL stili `virtual-host`. **Henüz canlı servise bağlanmadı** (güncel kod deploy edilirken `${{alinir-media.*}}` referanslarıyla bağlanacak). |
| **GitHub** (`github` plugin / `gh.cmd`) | ✅ Tam erişim | Hesap: `Nerplax` (`scopes: repo, read:org, gist, workflow`). Henüz `alinir-mi` deposu yok. |
| **Cloudflare** (`cloudflare_cloudflare`) | ✅ Tam erişim | Hesap: `alperensamet0644@gmail.com` (`account_id: be7466ef63bdc8b7d181c49888a73ae5`). Henüz alan adı (zone) yok. **Not:** Cloudflare R2 şu an panelden pasif (`HTTP 403 code 10042: Please enable R2 through the Cloudflare Dashboard`). |
| **Firebase** (`firebase-tools`) | ✅ Tam erişim | Giriş yapıldı (`alperensamet0644@gmail.com`). Proje: `alinir-mi-bildirim` (Project Number `982158271650`, Display Name `Alinir Mi Bildirim`). |
| **Expo / EAS** (`expo_expo`) | ✅ Tam erişim | `appId: 3a3020b5-21d9-495f-b100-2755aba14c25` (`@honeymustard0644/alinir-mi`). |
| **Better Stack** (`betterstack_betterstack`) | ✅ Tam erişim | Canlı monitör: `Alınır mı? Beta API` (ID `5327456`) → `https://energetic-encouragement-production-0cb39c9e.up.railway.app/health` → **UP**. |

### Canlı Railway Değişken Özeti (`energetic-encouragement`)
- **Mevcut (dokunma / mühürlüleri yeniden oluşturma):** `NODE_ENV`, `ALINIR_DB_PATH`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `ALINIR_PUSH_ENABLED`, `ALINIR_ADMIN_ORIGIN`, `ALINIR_BACKUP_S3_BUCKET`, `ALINIR_BACKUP_S3_ENDPOINT` ve mühürlüler (`ALINIR_ADMIN_KEY`, `ALINIR_ADMIN_TOTP_SECRET`, `ALINIR_BACKUP_KEY`, `ALINIR_BACKUP_S3_ACCESS_KEY_ID`, `ALINIR_BACKUP_S3_SECRET_ACCESS_KEY`, `ALINIR_EXPO_PUSH_ACCESS_TOKEN`).
- **Bağlanacak yeni medya değişkenleri (yeni deploy ile birlikte):**
  - `ALINIR_MEDIA_S3_BUCKET=${{alinir-media.BUCKET}}`
  - `ALINIR_MEDIA_S3_ENDPOINT=${{alinir-media.ENDPOINT}}`
  - `ALINIR_MEDIA_S3_REGION=${{alinir-media.REGION}}`
  - `ALINIR_MEDIA_S3_ACCESS_KEY_ID=${{alinir-media.ACCESS_KEY_ID}}`
  - `ALINIR_MEDIA_S3_SECRET_ACCESS_KEY=${{alinir-media.SECRET_ACCESS_KEY}}`
  - `ALINIR_MEDIA_S3_PREFIX=alinir-mi/media`
- **Yedekleme (Tigris → erişilebilir depo, sıfır veri kaybı):**
  - Canlı veritabanı Railway `/data` diskinde olduğu için yedek hedefini değiştirmek canlı veride sıfır kayıp yaratır; yeni hedef ertesi günlük yedekte (veya elle doğrulama yüklemesiyle) taze şifreli arşiv yazar, eski Tigris yedekleri de 7 gün boyunca saklanmaya devam eder.
  - Kullanıcı R2'yi Cloudflare panelinden etkinleştirirse **Cloudflare R2** kullanılabilir; etkinleştirmezse ekstra kart/panel gerektirmeyen alternatif olarak **farklı bölgede (`ams` Avrupa) ikinci bir Railway Bucket (`alinir-backups`)** kurulup `${{alinir-backups.*}}` referanslarıyla bağlanabilir (mevcut mühürlü `ALINIR_BACKUP_KEY` aynen korunur!).

---

## 3. Onaylanmış Görev Planı (Yeni Sohbette `/goal` ile Uygulanacak)

### Aşama 1: GitHub Özel Repo + Railway Bağlantısı + Medya/Yedek Depoları
- `.gitignore` güncellemesi: `release/android/` altındaki ~340 MB `.apk` ve `.aab` ikililerinin (ve `*.keystore`, `*.jks`) repoya girmemesi için `*.apk`, `*.aab`, `*.keystore`, `*.jks` kurallarını ekle (`GOOGLE-PLAY.md` ve mağaza görselleri kalabilir).
- Yerel klasörde `git init`, temiz ilk commit, `Nerplax/alinir-mi` özel (`--private`) GitHub reposunu oluşturup push et.
- Railway `energetic-encouragement` servisini `Nerplax/alinir-mi` (`main`) reposuna bağla (`connect-service-source`), `ALINIR_MEDIA_S3_*` değişkenlerini `${{alinir-media.*}}` referanslarıyla ayarla.
- Yedekleme geçişini (kullanıcı Cloudflare R2'yi açtıysa R2; açmadıysa `ams` bölgesinde `alinir-backups` Railway Bucket) mevcut `ALINIR_BACKUP_KEY`'e dokunmadan sıfır kayıpla bağla.
- Deploy sonrası canlı `/health` yanıtını (`mediaStorage: "s3"`, `backupOffsite: true`) ve Better Stack monitörünün `UP` kaldığını doğrula.

### Aşama 2: Kullanıcı Adı (`@kullanıcı_adı`) + İsim Sistemi (Onaylandı)
- **Model & DB (`shared/model.ts`, `server/api/schema.mjs`, `server/accounts.mjs`, `server/api/actions-social.mjs`):**
  - `Profile` ve `PublicProfile` içine `username?: string` ve `usernameChangedAt?: number` (sadece `Profile` üzerinde) ekle; `name` (isim) korunur.
  - Format kuralları: `3–20` karakter, küçük harf (`a-z`, `0-9`, `_`, `.`), harf veya rakamla başlar, ardışık `..` yok, sonda `.` yok; sistem kelimeleri (`admin`, `operator`, `destek`, `support`, `alinirmi`, `mod`, `moderator`, `system`, `root`, `api`, `legal`, `help`) rezerve.
  - `member_public` tablosuna `username TEXT` sütunu + `CREATE UNIQUE INDEX IF NOT EXISTS member_public_username ON member_public(LOWER(username)) WHERE username IS NOT NULL` ile kesin benzersizlik.
  - Mevcut veritabanında `username` alanı boş olan kayıtlı hesaplar için başlangıçta otomatik benzersiz slug üret (migrasyon) veya onboarding/profil düzenlemeden güncellemeye izin ver (ilk kez otomatik atanan kullanıcı adı 14 gün kilidine takılmadan 1 kez değiştirilebilsin!).
  - **Değiştirme kuralı (Onaylandı):** Kullanıcı kendi seçtiği/değiştirdiği kullanıcı adını **14 günde bir** (`14 * 86_400_000` ms) değiştirebilsin; süre dolmadan değiştirmeye çalışırsa kalan gün sayısını gösteren anlaşılır Türkçe (ve EN) hata dönsün.
  - **Anlık müsaitlik kontrolü:** `GET /username-available?u=...` ucu (oturumlu istek, rate-limit'li) — `{ available: boolean, normalized: string, reason?: string }`.
- **UI & Gösterim Kuralları (Onaylandı):**
  - **Yorumlar, akış kartları, soru detayı, muadil önerileri, karşılaştırma gerekçeleri, bildirimler, haftanın yanıtları, keşif/ürün sayfaları:** **`@kullanıcı_adı`** gözüksün (`ProfileName` bileşeni merkezî olarak `person.username ? '@' + person.username : displayName(name)` göstersin; profil başlığı için ayrı `showFullName` veya başlık düzeni kullanılsın).
  - **Profil üst kartı (`MemberProfile.tsx`):** **İsim üstte** (büyük başlık), hemen altında **`@kullanıcı_adı`** (onaylandı!).
  - **Kayıt (`AuthForm.tsx`):** E-posta ile kayıtta hem **İsim** hem **Kullanıcı adı** (anlık uygunluk kontrolü + `@` ön eki ile).
  - **Onboarding & Profil Düzenleme (`ProfileEditor.tsx`):** Google/Apple ilk girişinde isim otomatik gelir, kullanıcı adı seçilir; profil düzenlemede kullanıcı adı alanı + 14 günlük kural bilgilendirmesi yer alır.
  - Yeni tüm Türkçe metinlerin İngilizce karşılıkları `src/i18n/messages-en.ts` içine eklenecek (`npm run check:i18n` geçmeli).

### Aşama 3: Yeni Rozet Sistemi (Onaylandı)
- **Tasarım kuralı:** UI kodlamadan önce `ui-ux-pro-max` skill'i (`C:\Users\HP\.agents\skills\ui-ux-pro-max\SKILL.md`) kullanılacak; 5 tema paletine (`teal`, `pastel`, `blue`, `violet`, `amber`) + açık/koyu moda ve WCAG kontrast kurallarına tam uyumlu bileşenler yapılacak.
- **2 Katmanlı Mimari (`shared/community.ts`, `shared/model.ts`, `server/api/schema.mjs`, `server/api/actions-social.mjs`):**
  1. **Kademeli Kategori Uzmanlığı (Bronz / Gümüş / Altın):**
     - **Rehber (Bronz):** 3 faydalı yanıt, ≥3 farklı kişi
     - **Uzman (Gümüş):** 10 faydalı yanıt, ≥8 farklı kişi
     - **Usta (Altın):** 25 faydalı yanıt, ≥20 farklı kişi
     - Yorum ve muadil kartlarında o sorunun kategorisinde rozet varsa seviye rengi + unvanla görünür (örn. *Elektronik Uzmanı*).
  2. **5 "Alınır mı?" Güven Rozeti:**
     - **Gerçek Deneyimci (`experience`):** En az 1 adet *30 günlük değerlendirme* (veya satın alma sonrası deneyim notu) paylaşmış üye.
     - **Muadil Avcısı (`alternative`):** Önerdiği muadil soru sahibi tarafından *"Bunu aldım"* (`decision.kind === 'alternative'`) seçilmiş VEYA ≥3 faydalı muadil önerisi yapmış üye.
     - **Fiyat Dedektifi (`price`):** En az 5 farklı üründe topluluk fiyat doğrulaması (`priceVerifiers`) yapmış üye.
     - **Kararsız Dostu (`helper`):** En az 5 farklı soruya erken/faydalı katkı sunmuş üye (az yanıtlı veya ilk oylayıcı/yorumcu katkısı — SQLite'tan verimli hesaplanacak şekilde indeksli).
     - **Erken Katılımcı (`pioneer`):** Alfa/Beta döneminde katılan üyelere kalıcı rozet.
  3. **Profilde Vitrin + Kilitli İlerleme Görünümü (`MemberProfile.tsx`):**
     - **Rozetler** sekmesinde kazanılan rozetler üstte renkli/seviyeli kartlarla, henüz kazanılmamış rozetler altta **"Nasıl kazanılır?" açıklaması + ilerleme çubuğu (`X / Y`)** ile listelenir (boş ekran yerine net hedef).
     - Kullanıcı kazandığı rozetlerden 1 tanesini **"Öne çıkan rozet" (`featuredBadge`)** olarak seçebilir (`action.type === 'featuredBadge'` veya `profile` aksiyonu ile).
     - Yorum/muadil kartlarında o kategoriye özel rozet varsa öncelikli olarak o görünür; yoksa kullanıcının seçtiği **öne çıkan rozet** tek, sade bir etiket olarak görünür (görsel kalabalık yok, en fazla 1 rozet etiketi).
- **Performans & Veri Bütünlüğü:**
  - Yeni rozet sinyalleri (deneyim/30 gün inceleme, seçilen muadil, fiyat doğrulama, kararsız dostu, kayıt tarihi/beta bayrağı) SQLite yardımcı indeks tablosu üzerinden `O(K)` hızda hesaplanmalı (`allPosts` tam tablo taraması yapılmamalı!); gizlenen/silinen/engellenen içerikler düşmeli.
- **Doğrulama:**
  - `npm run typecheck` (0 hata)
  - `npm run check:i18n` (tüm yeni TR/EN metinler eksiksiz)
  - `npm test` (tüm eski 80 test + `@kullanıcı_adı`, 14 gün limiti, müsaitlik ucu, yeni rozet hesaplamaları, vitrin rozeti ve indeks tutarlılığı testleri yeşil)

---

## 4. Dikkat Edilecek Global Kurallar
- Tüm sohbet, açıklamalar ve hata mesajları sade Türkçe; kod/dosya/değişken adları İngilizce.
- Harici yeni npm paketi kurmadan mevcut Expo / Lucide / Node yerleşik kütüphaneleriyle çöz (gerekiyorsa tek cümleyle onay al).
- Gizli anahtar/token/parola asla koda veya repoya yazılmaz; mühürlü Railway değişkenlerine dokunulmaz.
- Bitince 2–3 maddelik kısa **"Nasıl Test Edersin?"** özeti ekle.
