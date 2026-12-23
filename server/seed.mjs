import { criteria } from '../shared/model.ts';

export function seedData(now = Date.now()) {
  const users = [
    ['deniz', 'Deniz K.'], ['ece', 'Ece A.'], ['berk', 'Berk S.'], ['nil', 'Nil D.'],
    ['arda', 'Arda Y.'], ['selin', 'Selin T.'], ['mert', 'Mert E.'], ['asli', 'Aslı G.'],
  ];
  const authors = users.map(([id, name]) => ({ id, name, username: id, pioneer: true, interests: [], saved: [] }));
  const products = [
    {
      id: 'studio-anc', authorId: 'deniz', product: 'Studio ANC 2', artwork: 'headphones',
      category: 'Elektronik', subcategory: 'Kulaklık', price: 4299,
      question: 'Bu kulaklık 4.299 TL’ye alınır mı?',
      details: 'Günde 2 saat toplu taşıma kullanıyorum. Gürültü engelleme ve rahatlık benim için önemli. Bu bütçede daha iyi bir seçenek var mı?',
      specs: 'Kablosuz · Aktif gürültü engelleme · Kulak üstü', hours: 2, base: 8.7,
    },
    {
      id: 'metro-backpack', authorId: 'ece', product: 'Metro 18 L', category: 'Giyim ve Aksesuar',
      subcategory: 'Çanta', price: 1699, question: 'Bu çanta günlük kullanım için iyi mi?',
      details: '14 inç bilgisayar ve spor kıyafeti taşıyacağım. Omuz askılarının rahat olması önemli.',
      specs: '18 litre · Dizüstü bölmesi', hours: 4, base: 7.8,
    },
    {
      id: 'brew-mini', authorId: 'selin', product: 'Brew Mini', category: 'Ev ve Mutfak',
      subcategory: 'Kahve Makinesi', price: 5890, question: 'Evde ilk espresso makinem olsun mu?',
      details: 'Sabahları iki kahve yapıyorum. Az yer kaplamasını ve kolay temizlenmesini istiyorum.',
      specs: 'Manuel espresso · Süt köpürtücü', hours: 9, base: 8.4,
    },
    {
      id: 'ink-line', authorId: 'nil', product: 'Ink Line', category: 'Kozmetik ve Bakım',
      subcategory: 'Makyaj', price: 389.90, question: 'Bu eyeliner gün boyu dağılmadan kalıyor mu?',
      details: 'Yağlı göz kapağında deneyen var mı? İnce uçlu ve mat bir ürün arıyorum.',
      specs: 'Keçe uç · Mat siyah', hours: 29, base: 7.4, audience: { ownersPreferred: true },
    },
    {
      id: 'vista-14', authorId: 'berk', product: 'Vista 14', category: 'Elektronik',
      subcategory: 'Bilgisayar', price: 24990, question: 'Üniversite ve yazılım için 14 inç yeterli mi?',
      details: 'Her gün okula taşıyacağım. Pil ömrü ve klavye hissi önemli.',
      specs: '14 inç · 16 GB RAM · 512 GB SSD', hours: 48, base: 8.2,
    },
    {
      id: 'trail-2', authorId: 'arda', product: 'Trail Duo 2', category: 'Spor ve Outdoor',
      subcategory: 'Kamp', price: 3190, question: 'Hafta sonu kampı için bu çadır alınır mı?',
      details: 'İki kişi kullanacağız. Kurulum kolaylığı ve yağmur performansı önceliğim.',
      specs: '2 kişilik · Çift katlı', hours: 154, base: 7.8,
    },
  ];
  const posts = products.map(({ hours, base, ...post }, index) => {
    const createdAt = now - hours * 3_600_000;
    const voters = authors.filter(person => person.id !== post.authorId).slice(0, index === 0 ? 7 : 5);
    const voteTime = createdAt + 900_000;
    return {
      ...post, createdAt, audience: post.audience ?? {}, entries: [],
      votes: Object.fromEntries(voters.map((person, position) => [
        person.id, { choice: position < (index === 0 ? 5 : 3) ? 'buy' : 'skip', at: voteTime },
      ])),
      ratings: Object.fromEntries(voters.slice(0, index === 0 ? 5 : 4).map((person, position) => [
        person.id, {
          at: voteTime,
          scores: Object.fromEntries(criteria(post.category, post.subcategory).map((label, column) => [
            label, Math.min(10, Math.round(base + ((position + column) % 4 - 1.5) * 0.65)),
          ])),
        },
      ])),
    };
  });
  posts[0].entries = [
    { id: 'studio-comment', createdAt: posts[0].createdAt + 25 * 60_000, authorId: 'ece', text: 'İki aydır kullanıyorum. Metroda iyi iş çıkarıyor. Gözlükle 2 saat civarında hafif baskı hissettim.', owns: true, helpful: ['arda', 'berk', 'nil'] },
    { id: 'studio-alt-1', createdAt: posts[0].createdAt + 42 * 60_000, authorId: 'berk', product: 'Sound Form 3', price: 3799, text: 'Biraz daha hafif. Uzun yolculukta rahatlık öncelikse ben bunu seçerdim.', owns: true, helpful: ['ece', 'mert'] },
    { id: 'studio-alt-2', createdAt: posts[0].createdAt + 68 * 60_000, authorId: 'asli', product: 'Quiet Loop', price: 4499, text: 'Daha güçlü gürültü engelleme arıyorsan bu seçeneğe de bak.', owns: false, helpful: ['selin'] },
  ];
  posts[1].entries = [
    { id: 'metro-alt-1', createdAt: posts[1].createdAt + 30 * 60_000, authorId: 'nil', product: 'Daily Pack 16', price: 1399, text: '14 inç bilgisayar sığıyor. Omuz askıları kalın ve yan gözü var.', owns: true, helpful: ['asli'] },
    { id: 'metro-alt-2', createdAt: posts[1].createdAt + 55 * 60_000, authorId: 'mert', product: 'City Rolltop 20', price: 1799, text: 'Spor kıyafeti de taşıyacaksan açılır üst kısmı işine yarar.', owns: false, helpful: [] },
  ];
  return { authors, posts };
}
