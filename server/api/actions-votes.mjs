import {
  criteria,
  priceLabel,
  productsOf,
  voteReasons,
} from '../../shared/model.ts';
import { priceQuote } from '../../shared/priceFreshness.ts';
import { ApiError } from '../accounts.mjs';
import { cleanText, price, priceInfo } from './validation.mjs';

export function handleVoteAndPriceAction(ctx, me, post, owner, matches, closed, now, action, uploads) {
  const { completeConsultation, pricePublished, notify, setWatch, updateProfile, mediaStore, schema } = ctx;
  switch (action.type) {
    case 'reprice': {
      if (!owner) throw new ApiError('Fiyatı yalnızca soru sahibi değiştirebilir.', 403);
      const next = price(action.price);
      if (next === post.price) throw new ApiError('Yeni fiyat önceki fiyattan farklı olmalı.');
      const previousVotes = post.votes;
      const previousEnd = post.consultation?.endsAt;
      if (closed && !post.consultation.notified) completeConsultation(post, me);
      (post.rounds ??= []).push({
        price: post.price,
        closedAt: Math.min(now, previousEnd ?? now),
        votes: previousVotes,
        priceInfo: post.priceInfo,
      });
      if (post.consultation) {
        post.consultation = { hours: post.consultation.hours, endsAt: now + post.consultation.hours * 3_600_000 };
      }
      post.votes = {};
      post.price = next;
      post.priceInfo = priceInfo(action.priceInfo);
      delete post.priceVerifiers;
      const alerted = pricePublished(post, me.id, productsOf(post)[0], next, post.priceInfo);
      notify(
        post,
        me.id,
        post.product + ' için yeni fiyat: ' + priceLabel(next) + '. Oylama yeniden açıldı.',
        member => !alerted.has(member.id) && (member.following?.includes(post.id) || Object.hasOwn(previousVotes, member.id)),
        undefined,
        undefined,
        undefined,
        [...schema.followersOf(post.id), ...Object.keys(previousVotes)],
      );
      return true;
    }
    case 'confirmPrice': {
      if (owner || !matches) throw new ApiError('Bu fiyatı onaylayamazsın.', 403);
      if (!['first', 'second'].includes(action.side) || typeof action.enabled !== 'boolean') {
        throw new ApiError('Geçerli bir ürün seç.');
      }
      const item = action.side === 'first' ? post : post.contender;
      if (!item || action.round !== (post.rounds?.length ?? 0) || action.quote !== priceQuote(item)) {
        throw new ApiError('Fiyat değişti. Güncel fiyatı kontrol edip tekrar dene.', 409);
      }
      const checks = (item.priceVerifiers ??= {});
      if (action.enabled) checks[me.id] ??= Date.now();
      else delete checks[me.id];
      return true;
    }
    case 'target': {
      const vote = post.votes[me.id];
      if (owner || !matches || vote?.choice !== 'skip') throw new ApiError('Hedef fiyat için önce Alma oyu ver.', 403);
      if (action.value === null) delete vote.target;
      else {
        const target = price(action.value);
        if (target >= post.price) throw new ApiError('Mevcut fiyattan düşük bir tutar gir.');
        vote.target = target;
      }
      if (typeof action.watch === 'boolean') {
        setWatch(me, productsOf(post)[0], action.watch ? action.value : null);
        updateProfile.run(JSON.stringify(me), me.id);
      }
      return true;
    }
    case 'ballot': {
      if (!post.contender) throw new ApiError('Bu bir karşılaştırma sorusu değil.');
      const previous = post.ballots[me.id];
      if (action.side === null) {
        mediaStore.replacePhotos(previous, [], true, post.id, 'ballot');
        delete post.ballots[me.id];
        return true;
      }
      if (owner || !matches) throw new ApiError('Bu soruda oy veremezsin.', 403);
      if (!['first', 'second'].includes(action.side)) throw new ApiError('Geçerli bir ürün seç.');
      post.ballots[me.id] = {
        side: action.side,
        reason: cleanText(action.reason, 'Gerekçe', 280),
        at: Date.now(),
        ...mediaStore.replacePhotos(previous, uploads, action.removePhoto || previous?.side !== action.side, post.id, 'ballot'),
      };
      return true;
    }
    case 'vote': {
      if (action.choice === null) {
        delete post.votes[me.id];
        return true;
      }
      if (owner || !matches) throw new ApiError('Bu soruda oy veremezsin.', 403);
      if (!['buy', 'skip'].includes(action.choice)) throw new ApiError('Geçerli bir oy seç.');
      if (post.votes[me.id]?.choice !== action.choice) {
        post.votes[me.id] = { choice: action.choice, at: Date.now() };
      }
      return true;
    }
    case 'voteReason': {
      const vote = post.votes[me.id];
      if (owner || !matches || !vote) throw new ApiError('Gerekçe eklemek için önce oy ver.', 403);
      if (vote.choice !== action.choice) throw new ApiError('Oyun değişti. Güncel oyu kontrol et.', 409);
      if (action.reason === null) delete vote.reason;
      else {
        if (!voteReasons[vote.choice].includes(action.reason)) throw new ApiError('Geçerli bir oy gerekçesi seç.');
        vote.reason = action.reason;
      }
      return true;
    }
    case 'defer': {
      const vote = post.votes[me.id];
      if (owner || !matches || vote?.choice !== 'skip') throw new ApiError('Ertelemek için önce Alma oyu ver.', 403);
      if (action.note === null) delete vote.deferred;
      else {
        if (typeof action.note !== 'string') throw new ApiError('Erteleme notunu kontrol et.');
        const note = cleanText(action.note, 'Erteleme notu', 280);
        vote.deferred = { at: vote.deferred?.at ?? now, price: post.price, note };
      }
      return true;
    }
    case 'rating': {
      if (owner || !matches) throw new ApiError('Bu soruda puan veremezsin.', 403);
      const scores =
        action.scores && typeof action.scores === 'object' && !Array.isArray(action.scores)
          ? Object.entries(action.scores)
          : [];
      const labels = criteria(post.category, post.subcategory);
      if (
        !scores.length ||
        scores.some(([label, score]) => !labels.includes(label) || !Number.isInteger(score) || score < 1 || score > 10)
      ) {
        throw new ApiError('En az bir özelliğe 1 ile 10 arasında puan ver.');
      }
      post.ratings[me.id] = { scores: Object.fromEntries(scores), at: Date.now() };
      return true;
    }
    default:
      return false;
  }
}
