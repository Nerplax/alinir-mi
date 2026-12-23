import { randomUUID } from 'node:crypto';
import { ageGroups, categories, genders } from '../../shared/model.ts';
import { hasEarnedFeaturedBadge, isValidTrustBadgeId } from '../../shared/badges.ts';
import { policyVersion } from '../../shared/policy.ts';
import { modelIndex } from '../../shared/products.ts';
import { filteredModels, searchKey } from '../../shared/recommendations.ts';
import { usernameCooldownRemainingDays, validateUsername } from '../../shared/username.ts';
import { ApiError } from '../accounts.mjs';
import { cleanText, option, price, searchFilters, url } from './validation.mjs';

export function handleMemberAction(ctx, me, action, uploads) {
  const { updateProfile, safety, authStore, diagnostics, mediaStore, state, reply } = ctx;
  const photo = uploads[0];

  if (action.type === 'acceptTerms') {
    if (action.version !== policyVersion || !['tr', 'en'].includes(action.language)) {
      throw new ApiError('Güncel sözleşmeyi incele.', 409);
    }
    if (me.terms?.version !== policyVersion) {
      me.terms = { version: policyVersion, language: action.language, at: Date.now() };
      updateProfile.run(JSON.stringify(me), me.id);
    }
    return reply(me, { bootstrap: true });
  }
  if (action.type === 'block' || action.type === 'report') {
    const result = safety.action(me, action);
    ctx.schema.bumpMemberRev(me.id);
    if (action.type === 'block') ctx.schema.bumpMemberRev(action.subject);
    if (result?.autoHidden) ctx.schema.bumpFeedRev();
    return reply(me, action.type === 'block' || result?.autoHidden ? { bootstrap: true } : {});
  }
  if (action.type === 'followSearch') {
    if (typeof action.enabled !== 'boolean') throw new ApiError('Takip seçimi geçersiz.');
    const filters = searchFilters(action.filters);
    const key = searchKey(filters);
    const searches = me.searches ?? [];
    if (!action.enabled) me.searches = searches.filter(s => s.key !== key);
    else if (!searches.some(s => s.key === key)) {
      const seen = filteredModels(modelIndex(state(me)).values(), filters).map(p => p.key);
      me.searches = [...searches, { key, filters, seen }];
    }
    updateProfile.run(JSON.stringify(me), me.id);
    return reply(me);
  }
  if (action.type === 'readNotices') {
    for (const notice of me.notices ?? []) {
      if (action.noticeId === undefined || notice.id === action.noticeId) notice.read = true;
    }
    updateProfile.run(JSON.stringify(me), me.id);
    safety.readReceipts(me.id, action.noticeId);
    return reply(me);
  }
  if (['diagnosticsPreference', 'bugReport', 'crashDiagnostic'].includes(action.type)) {
    const { account } = authStore.decorate(me);
    if (!account || me.terms?.version !== policyVersion) {
      throw new ApiError('Devam etmek için giriş yap veya hesap aç.', 403);
    }
    if (action.type === 'diagnosticsPreference') {
      if (typeof action.enabled !== 'boolean') throw new ApiError('Geçersiz seçim.');
      me.diagnosticsOptIn = action.enabled;
      updateProfile.run(JSON.stringify(me), me.id);
    } else diagnostics.submit(me, account, action);
    return reply(me);
  }
  if (action.type === 'featuredBadge') {
    const raw = action.badge;
    if (raw === null) {
      delete me.featuredBadge;
    } else if (
      raw &&
      typeof raw === 'object' &&
      ((raw.kind === 'category' && categories.includes(raw.category)) ||
        (raw.kind === 'trust' && isValidTrustBadgeId(raw.id)))
    ) {
      const normalized = raw.kind === 'category' ? { kind: 'category', category: raw.category } : { kind: 'trust', id: raw.id };
      const selfPublic = ctx.schema.loadPublicPeople([me.id], safety.excluded(me), ctx.excludedDemoIds)[me.id];
      if (!hasEarnedFeaturedBadge(selfPublic, normalized)) {
        throw new ApiError('Bu rozeti öne çıkarmak için önce kazanmalısın.', 400);
      }
      me.featuredBadge = normalized;
    } else {
      throw new ApiError('Geçerli bir rozet seç.');
    }
    updateProfile.run(JSON.stringify(me), me.id);
    ctx.schema.bumpFeedRev();
    return reply(me, { includeSelfPublic: true });
  }
  if (action.type === 'profile') {
    const input = action.profile;
    if (!input || !Array.isArray(input.interests) || input.interests.some(item => !categories.includes(item))) {
      throw new ApiError('İlgi alanlarını kontrol et.');
    }
    const previousName = me.name;
    const previousUsername = me.username;
    if (input.username !== undefined) {
      const checked = validateUsername(input.username);
      if (!checked.ok) throw new ApiError(checked.message, 400);
      if (checked.normalized !== me.username) {
        const remainingDays = usernameCooldownRemainingDays(me.usernameChangedAt);
        if (remainingDays > 0) {
          throw new ApiError(
            `Kullanıcı adını 14 günde bir değiştirebilirsin. Yeni değişiklik için ${remainingDays} gün kaldı.`,
            400,
          );
        }
        if (!ctx.schema.isUsernameAvailable(checked.normalized, me.id)) {
          throw new ApiError('Bu kullanıcı adı zaten alınmış.', 409);
        }
        me.username = checked.normalized;
        me.usernameChangedAt = Date.now();
      }
    }
    me.avatar = mediaStore.replacePhoto(me.avatar, photo, action.removePhoto === true, 'member:' + me.id, 'avatar');
    me.name = cleanText(input.name, 'Görünen ad', 40, true);
    me.gender = option(input.gender, genders, 'Geçerli bir cinsiyet seç.');
    me.age = option(input.age, ageGroups, 'Geçerli bir yaş aralığı seç.');
    me.interests = [...new Set(input.interests)];
    if (typeof input.shareDemographics === 'boolean') me.shareDemographics = input.shareDemographics;
    me.onboardingPending = false;
    updateProfile.run(JSON.stringify(me), me.id);
    if (me.name !== previousName || me.username !== previousUsername) ctx.schema.bumpFeedRev();
    return reply(me, { includeSelfPublic: true });
  }
  return null;
}

export function handlePostSocialAction(ctx, me, post, matches, excluded, action, uploads) {
  const { updateProfile, reply, mediaStore, entryVisible, pricePublished, notify, schema } = ctx;
  switch (action.type) {
    case 'follow': {
      const following = new Set(me.following ?? []);
      if (action.enabled === true) following.add(post.id);
      else following.delete(post.id);
      me.following = [...following];
      updateProfile.run(JSON.stringify(me), me.id);
      return { handled: true, response: reply(me) };
    }
    case 'save': {
      me.saved = me.saved.includes(post.id) ? me.saved.filter(id => id !== post.id) : [post.id, ...me.saved];
      updateProfile.run(JSON.stringify(me), me.id);
      return { handled: true, response: reply(me) };
    }
    case 'entry': {
      if (!matches) throw new ApiError('Bu sorunun yanıt filtresi profilinle eşleşmiyor.', 403);
      const input = action.entry;
      if (!input) throw new ApiError('Yanıtını yaz.');
      const product = cleanText(input.product, 'Ürün adı', 80);
      let parent;
      if (input.parentId !== undefined) {
        parent = post.entries.find(entry => entry.id === input.parentId);
        if (product || !parent || parent.product || parent.parentId || !entryVisible(post, parent, excluded)) {
          throw new ApiError('Yanıtlanacak yorum bulunamadı.', 404);
        }
      }
      const id = randomUUID();
      post.entries.push({
        id,
        createdAt: Date.now(),
        ...mediaStore.replacePhotos(undefined, uploads, false, post.id, id),
        authorId: me.id,
        owns: input.owns === true,
        helpful: [],
        text: cleanText(input.text, 'Yanıt', 600, true),
        ...(parent && { parentId: parent.id }),
        ...(product ? { product, brand: cleanText(input.brand, 'Marka', 80), price: price(input.price), url: url(input.url) } : {}),
      });
      if (product) {
        const entry = post.entries.at(-1);
        const alerted = pricePublished(
          post,
          me.id,
          { category: post.category, subcategory: post.subcategory, product, brand: entry.brand },
          entry.price,
        );
        notify(
          post,
          me.id,
          post.product + ' için yeni muadil: ' + product,
          member => !alerted.has(member.id) && member.following?.includes(post.id),
          'comment',
          undefined,
          undefined,
          schema.followersOf(post.id),
        );
      } else {
        notify(
          post,
          me.id,
          member => (member.id === parent?.authorId ? 'Yorumuna yeni yanıt: ' : 'Takip ettiğin soruya yeni yorum: ') + post.question,
          member => member.id === parent?.authorId || member.following?.includes(post.id),
          'comment',
          undefined,
          id,
          [...schema.followersOf(post.id), ...(parent ? [parent.authorId] : [])],
        );
      }
      return { handled: true };
    }
    case 'entryReaction':
    case 'helpful': {
      const entry = post.entries.find(item => item.id === action.entryId);
      if (!entryVisible(post, entry, excluded)) throw new ApiError('Yanıt bulunamadı.', 404);
      if (entry.authorId === me.id) throw new ApiError('Kendi yanıtına tepki veremezsin.', 403);
      const reaction = action.type === 'helpful' ? (entry.helpful.includes(me.id) ? null : 'helpful') : action.reaction;
      if (![null, 'helpful', 'unhelpful'].includes(reaction)) throw new ApiError('Geçerli bir tepki seç.');
      entry.helpful = entry.helpful.filter(id => id !== me.id);
      entry.unhelpful = (entry.unhelpful ?? []).filter(id => id !== me.id);
      if (reaction) entry[reaction].push(me.id);
      return { handled: true };
    }
    default:
      return { handled: false };
  }
}
