import {
  canRespond,
  consultationIsOver,
  productKey,
  productsOf,
  reviewDue,
} from '../../shared/model.ts';
import { advisedOn, adviserIds } from '../../shared/community.ts';
import { priceQuote } from '../../shared/priceFreshness.ts';
import { ApiError } from '../accounts.mjs';
import { cleanText, question } from './validation.mjs';

export function handleNewQuestion(ctx, me, action, uploads, secondUploads) {
  const { findSubmission, findPost, addPost, addSubmission, mediaStore, pricePublished, notify, checkSearches, reply, schema } = ctx;
  const submission = action.submissionId;
  if (submission !== undefined && (typeof submission !== 'string' || !/^[a-z0-9-]{10,80}$/.test(submission))) {
    throw new ApiError('Taslak kimliği geçersiz.');
  }
  const previous = submission && findSubmission.get(me.id, submission);
  if (previous) {
    if (!findPost.get(previous.postId)) throw new ApiError('Bu taslak daha önce paylaşılmış ve soru silinmiş.', 410);
    return reply(me, { postId: previous.postId, extra: { createdId: previous.postId } });
  }
  const post = question(action.question, me.id);
  if (uploads.length) Object.assign(post, mediaStore.replacePhotos(undefined, uploads, false, post.id, null));
  if (secondUploads.length && post.contender) {
    Object.assign(post.contender, mediaStore.replacePhotos(undefined, secondUploads, false, post.id, null));
  }
  addPost.run(post.id, JSON.stringify(post));
  schema.syncPostIndex(post);
  schema.bumpFeedRev();
  if (submission) addSubmission.run(me.id, submission, post.id);
  const items = productsOf(post);
  const alerted = pricePublished(post, me.id, items[0], post.price, post.priceInfo);
  if (post.contender) {
    for (const id of pricePublished(post, me.id, items[1], post.contender.price, post.contender.priceInfo)) alerted.add(id);
  }
  const keys = items.map(productKey);
  notify(
    post,
    me.id,
    'Kullandığın ürün hakkında yeni soru: ' + post.question,
    member => !alerted.has(member.id) && canRespond(post, member) && member.owned?.some(item => keys.includes(productKey(item))),
    undefined,
    undefined,
    undefined,
    schema.ownersOf(keys),
  );
  checkSearches(me, post.id, keys);
  return reply(me, { postId: post.id, extra: { createdId: post.id } });
}

export function handleDeleteQuestion(ctx, me, post, owner) {
  const { database, mediaStore, findProfile, updateProfile, reply, schema } = ctx;
  if (!owner) throw new ApiError('Bu işlemi yalnızca soru sahibi yapabilir.', 403);
  mediaStore.removeAllForPost(post.id);
  database.prepare('DELETE FROM reports WHERE post=?').run(post.id);
  database.prepare('DELETE FROM posts WHERE id=?').run(post.id);
  schema.removePostIndex(post.id);
  schema.bumpFeedRev();
  for (const memberId of schema.membersReferencingPost(post.id)) {
    const memberRow = findProfile.get(memberId);
    if (!memberRow) continue;
    const member = JSON.parse(memberRow.data);
    const previous = JSON.stringify(member);
    member.saved = member.saved.filter(id => id !== post.id);
    if (member.following) member.following = member.following.filter(id => id !== post.id);
    if (member.notices) member.notices = member.notices.filter(notice => notice.postId !== post.id);
    if (JSON.stringify(member) !== previous) updateProfile.run(JSON.stringify(member), member.id);
  }
  me.saved = me.saved.filter(id => id !== post.id);
  if (me.following) me.following = me.following.filter(id => id !== post.id);
  if (me.notices) me.notices = me.notices.filter(notice => notice.postId !== post.id);
  return reply(me, { deletedPostId: post.id });
}

export function handleEditQuestion(ctx, me, post, owner, action, uploads, secondUploads) {
  const { mediaStore, updatePost, checkSearches, reply, schema } = ctx;
  if (!owner) throw new ApiError('Bu işlemi yalnızca soru sahibi yapabilir.', 403);
  const input = action.question;
  const next = question(input, me.id);
  const changedKind = !!next.contender !== !!post.contender;
  const previousItems = productsOf(post);
  const changedItems = productsOf(next).some(
    (item, index) => productKey(item) !== productKey(previousItems[index] ?? item),
  );
  const interaction =
    consultationIsOver(post) ||
    post.entries.length ||
    post.rounds?.length ||
    post.decision ||
    [post.votes, post.ballots, post.ratings].some(map => Object.keys(map ?? {}).length);
  if (changedKind || (changedItems && interaction)) {
    throw new ApiError('Etkileşim alan ürünün türü veya modeli değiştirilemez.', 409);
  }
  if (
    post.contender
      ? interaction && (next.price !== post.price || next.contender?.price !== post.contender.price)
      : next.price !== post.price
  ) {
    throw new ApiError(
      post.contender ? 'Oy alan karşılaştırmanın fiyatları sabit kalır.' : 'Fiyatı ürünün fiyat geçmişinden güncelle.',
      409,
    );
  }
  const newLink = next.image;
  const primary = mediaStore.replacePhotos(post, uploads, !!newLink, post.id, null, input.keepPhotos);
  const secondary =
    next.contender &&
    mediaStore.replacePhotos(post.contender, secondUploads, false, post.id, null, input.keepContenderPhotos);
  const { product, category, subcategory, brand, specs, details, url, audience } = next;
  // Older clients omit priceInfo when editing. An explicit empty object clears it.
  if (!Object.hasOwn(input, 'priceInfo')) next.priceInfo = post.priceInfo;
  if (next.contender && !Object.hasOwn(input.contender, 'priceInfo')) next.contender.priceInfo = post.contender.priceInfo;
  const sameFirst = productKey(post) === productKey(next) && priceQuote(post) === priceQuote(next);
  const sameSecond =
    next.contender &&
    productKey(previousItems[1]) === productKey(productsOf(next)[1]) &&
    priceQuote(post.contender) === priceQuote(next.contender);
  Object.assign(post, {
    product,
    category,
    subcategory,
    brand,
    specs,
    details,
    url,
    audience,
    price: next.price,
    question: next.question,
    priceInfo: next.priceInfo,
    priceVerifiers: sameFirst ? post.priceVerifiers : undefined,
    contender:
      next.contender && {
        ...next.contender,
        ...secondary,
        priceVerifiers: sameSecond ? post.contender.priceVerifiers : undefined,
      },
    ...primary,
    image: primary.image ?? newLink,
  });
  updatePost.run(JSON.stringify(post), post.id);
  schema.syncPostIndex(post);
  schema.bumpFeedRev();
  checkSearches(me, post.id, productsOf(post).map(productKey));
  return reply(me, { postId: post.id, extra: { createdId: post.id } });
}

export function handlePostLifecycle(ctx, me, post, owner, action, uploads) {
  const { mediaStore, notify, schema } = ctx;
  switch (action.type) {
    case 'monthReview': {
      if (!owner || !reviewDue(post) || action.purchasedAt !== post.purchasedAt) {
        throw new ApiError('Değerlendirme satın alma kararından 30 gün sonra açılır.', 403);
      }
      if (typeof action.again !== 'boolean') throw new ApiError('Yeniden alıp almayacağını seç.');
      const first = !post.monthReview;
      post.monthReview = {
        again: action.again,
        text: cleanText(action.text, 'Kullanım notu', 1000),
        ...mediaStore.replacePhotos(post.monthReview, uploads, action.removePhoto, post.id, 'month'),
        at: Date.now(),
      };
      if (first) {
        notify(
          post,
          me.id,
          'Bir ay sonra: ' + post.question,
          member => member.following?.includes(post.id) || advisedOn(post, member.id),
          undefined,
          undefined,
          undefined,
          [...schema.followersOf(post.id), ...adviserIds(post)],
        );
      }
      return true;
    }
    case 'experience': {
      if (!owner || !post.decision || post.decision.kind === 'passed') {
        throw new ApiError('Deneyimini satın alma kararından sonra paylaşabilirsin.', 403);
      }
      const experience = mediaStore.replacePhotos(
        { image: post.experienceImage, images: post.experienceImages },
        uploads,
        action.removePhoto,
        post.id,
        'experience',
      );
      post.experienceImage = experience.image;
      post.experienceImages = experience.images;
      post.experience = cleanText(action.text, 'Deneyim', 1000, true);
      return true;
    }
    case 'decision': {
      if (!owner) throw new ApiError('Kararı soruyu açan kişi paylaşabilir.', 403);
      const previous = JSON.stringify(post.decision);
      const { kind, entryId } = action.decision ?? {};
      if (kind === 'alternative' && post.entries.some(entry => entry.id === entryId && entry.product)) {
        post.decision = { kind, entryId };
      } else if (kind === 'bought' || kind === 'passed' || (kind === 'second' && post.contender)) {
        post.decision = { kind };
      } else {
        throw new ApiError('Geçerli bir karar seç.');
      }
      if (JSON.stringify(post.decision) !== previous) {
        mediaStore.replacePhotos(
          { image: post.experienceImage, images: post.experienceImages },
          [],
          true,
          post.id,
          'experience',
        );
        mediaStore.replacePhotos(post.monthReview, [], true, post.id, 'month');
        delete post.experienceImage;
        delete post.experienceImages;
        delete post.monthReview;
        post.purchasedAt = kind === 'passed' ? undefined : Date.now();
        delete post.experience;
        notify(
          post,
          me.id,
          post.product + ' için satın alma kararı paylaşıldı.',
          member => member.following?.includes(post.id) || advisedOn(post, member.id),
          undefined,
          'decision',
          undefined,
          [...schema.followersOf(post.id), ...adviserIds(post)],
        );
      }
      return true;
    }
    default:
      return false;
  }
}
