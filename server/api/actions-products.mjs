import { categories, photoLimit, productKey, subcategories } from '../../shared/model.ts';
import { ApiError } from '../accounts.mjs';
import { cleanText } from './validation.mjs';

export function handleProductAction(ctx, me, action, uploads) {
  const { mediaStore, updateProfile, setWatch, checkSearches, reply } = ctx;
  const photo = uploads[0];

  if (action.type === 'removeGallery') {
    const found = me.gallery?.find(p => p.image === action.image);
    if (!found) throw new ApiError('Fotoğraf bulunamadı.', 404);
    mediaStore.replacePhoto(found.image, undefined, true, 'member:' + me.id, 'gallery');
    me.gallery = me.gallery.filter(p => p !== found);
    updateProfile.run(JSON.stringify(me), me.id);
    ctx.schema.bumpFeedRev();
    return reply(me, { includePhotos: true, photoKeys: [productKey(found.item)] });
  }

  if (!['owned', 'gallery', 'shortlist', 'priceWatch'].includes(action.type)) return null;

  const item = action.product;
  if (
    !item ||
    !categories.includes(item.category) ||
    !subcategories(item.category).includes(item.subcategory) ||
    (['owned', 'shortlist'].includes(action.type) && typeof action.enabled !== 'boolean')
  ) {
    throw new ApiError('Geçerli bir ürün seç.');
  }
  const product = {
    category: item.category,
    subcategory: item.subcategory,
    product: cleanText(item.product, 'Ürün', 80, true),
    brand: cleanText(item.brand, 'Marka', 80),
  };
  const key = productKey(product);

  if (action.type === 'priceWatch') {
    setWatch(me, product, action.threshold);
  } else if (action.type === 'shortlist') {
    const list = me.shortlist ?? [];
    if (!action.enabled) me.shortlist = list.filter(p => productKey(p) !== key);
    else if (!list.some(p => productKey(p) === key)) {
      if (list.length >= 3) throw new ApiError('Kısa listen dolu. Önce bir modeli çıkar.');
      me.shortlist = [...list, product];
    }
  } else if (action.type === 'owned') {
    me.owned = (me.owned ?? []).filter(p => productKey(p) !== key);
    if (action.enabled) me.owned.push(product);
  } else if (!photo) {
    throw new ApiError('Bir fotoğraf seç.');
  }

  if (photo && ((action.type === 'owned' && action.enabled) || action.type === 'gallery')) {
    const gallery = (me.gallery ??= []);
    if (gallery.filter(p => productKey(p.item) === key).length + uploads.length > photoLimit) {
      throw new ApiError('En fazla 6 fotoğraf ekleyebilirsin.');
    }
    for (const upload of uploads) gallery.push({ item: product, image: mediaStore.savePhoto(upload, 'member:' + me.id, 'gallery') });
  }
  updateProfile.run(JSON.stringify(me), me.id);
  if (photo && (action.type === 'gallery' || (action.type === 'owned' && action.enabled))) {
    ctx.schema.bumpFeedRev();
    checkSearches(me, '', [key]);
  }
  return reply(me, { includePhotos: !!photo, ...(photo ? { photoKeys: [key] } : {}) });
}
